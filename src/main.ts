import { App, Notice, Plugin, TFile, getFrontMatterInfo, moment, PluginSettingTab, type SettingDefinition, type SettingDefinitionItem, normalizePath } from "obsidian";
import { buildAiInput, normalizeSuggestion } from "./ai";
import { aiSuggest } from "./fetch";
import type { ApiKeys, RecordData } from "./types";
import { mergeTags } from "./render";
import { AddModal, type Ctx, openQuoteFlow } from "./ui";
import { aiContext, createDefaultTemplates, isTemplate } from "./vault";

interface MarginaliaSettings {
  root: string;
}

const DEFAULT_SETTINGS: MarginaliaSettings = { root: "Marginalia" };

/** API keys live in Obsidian's secret storage under fixed IDs, never in data.json. */
const SECRET_IDS: Record<keyof ApiKeys, string> = {
  kakao: "oh-my-marginalia-kakao",
  spotifyId: "oh-my-marginalia-spotify-id",
  spotifySecret: "oh-my-marginalia-spotify-secret",
  tmdb: "oh-my-marginalia-tmdb-token",
  tmdbApiKey: "oh-my-marginalia-tmdb-api-key",
  igdbId: "oh-my-marginalia-igdb-id",
  igdbSecret: "oh-my-marginalia-igdb-secret",
  openaiKey: "oh-my-marginalia-openai-key",
  geminiKey: "oh-my-marginalia-gemini-key",
};

export default class MarginaliaPlugin extends Plugin {
  settings!: MarginaliaSettings;

  /** Vault folder where records and entity notes are created; "" = the vault itself (set as "/" or "."). */
  get root(): string {
    const root = normalizePath(this.settings.root.trim() || DEFAULT_SETTINGS.root);
    return root === "/" || root === "." ? "" : root;
  }

  private ctx(): Ctx {
    const get = (k: keyof ApiKeys) => this.app.secretStorage.getSecret(SECRET_IDS[k]) || null;
    return {
      root: this.root,
      keys: {
        kakao: get("kakao"),
        spotifyId: get("spotifyId"),
        spotifySecret: get("spotifySecret"),
        tmdb: get("tmdb"),
        tmdbApiKey: get("tmdbApiKey"),
        igdbId: get("igdbId"),
        igdbSecret: get("igdbSecret"),
        openaiKey: get("openaiKey"),
        geminiKey: get("geminiKey"),
      },
    };
  }

  async onload() {
    await this.loadSettings();
    const openAdd = (text = "") => new AddModal(this.app, this.ctx(), text).open();

    this.addRibbonIcon("book-heart", "기록 추가", () => openAdd());
    this.addCommand({ id: "add-record", name: "기록 추가 (노래/영상/책/게임/짤/팁/유튜브/웹)", callback: () => openAdd() });
    this.addCommand({
      id: "add-quote",
      name: "책 속 문장 추가",
      callback: () => openQuoteFlow(this.app, this.root),
    });
    this.addCommand({
      id: "ai-tags",
      name: "AI 태그 붙이기 (현재 노트 · 일기/문장 등)",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file?.extension !== "md") return false;
        if (!checking) void this.aiTags(file);
        return true;
      },
    });
    this.addCommand({
      id: "create-templates",
      name: "기본 템플릿 만들기 (템플릿 폴더)",
      callback: async () => {
        const made = await createDefaultTemplates(this.app);
        new Notice(made.length ? `템플릿을 만들었어요:\n${made.join("\n")}` : "템플릿이 이미 모두 있어요.");
      },
    });
    this.addCommand({
      id: "sync-properties",
      name: "속성 동기화 (tags, updated)",
      callback: () => void this.syncAll(),
    });
    // obsidian://marginalia?text=… (e.g. from an Alfred hotkey) opens 기록 추가, already looking the text up.
    this.registerObsidianProtocolHandler("marginalia", (p) => openAdd(p.text?.trim() ?? ""));
    this.addSettingTab(new MarginaliaSettingTab(this.app, this));

    // Our own write keeps the mtime and leaves the note in sync, so the "changed" event it fires writes nothing.
    this.registerEvent(this.app.metadataCache.on("changed", (file) => void this.sync(file)));
  }

  /**
   * Brings a record/quote's derived properties in line: `updated` = date of the file's last edit
   * (mtime, so a cache rebuild doesn't touch old notes), `tags` = my_tags ∪ ai_tags.
   * Returns whether the note was changed.
   */
  private async sync(file: TFile): Promise<boolean> {
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (!fm?.type || fm.type === "entity" || isTemplate(file)) return false;
    if (this.root && !file.path.startsWith(`${this.root}/`)) return false;
    const date = moment(file.stat.mtime).format("YYYY-MM-DD");
    const hasTagKeys = "my_tags" in fm || "ai_tags" in fm;
    const tags = mergeTags(fm.my_tags, fm.ai_tags);
    const current = mergeTags(fm.tags, []);
    const tagsInSync = !hasTagKeys || (tags.length === current.length && tags.every((t) => current.includes(t)));
    if (fm.updated === date && tagsInSync) return false;
    // Keep the mtime: this write is bookkeeping, not an edit, so `updated` must not move because of it.
    const { mtime } = file.stat;
    await this.app.fileManager.processFrontMatter(
      file,
      (f: Record<string, unknown>) => {
        f.updated = date;
        if (!tagsInSync) f.tags = tags;
      },
      { mtime },
    );
    return true;
  }

  /**
   * Tags a note the user wrote by hand (일기, 문장, …) from its text: `ai_tags` = AI's tags, `tags` = my_tags ∪ ai_tags.
   * Tags already on the note are kept as `my_tags`.
   */
  private async aiTags(file: TFile) {
    const key = this.ctx().keys.openaiKey;
    if (!key) return new Notice("설정에서 OpenAI Secret key를 넣어 주세요.");
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (fm?.ai === false) return new Notice("ai: false 노트라 AI에 보내지 않아요.");
    const text = await this.app.vault.cachedRead(file);
    const body = text.slice(getFrontMatterInfo(text).contentStart).trim().slice(0, 4000);
    if (!body) return new Notice("본문이 비어 있어요.");
    new Notice("AI 태그 찾는 중…");
    try {
      const vault = aiContext(this.app, this.root);
      const r: RecordData = { type: "diary", title: file.basename, fields: {}, entities: [] };
      const type = typeof fm?.type === "string" ? fm.type : "note"; // tells the model what kind of writing this is
      const raw = await aiSuggest(key, { ...buildAiInput(r, body, vault), type });
      const tags = normalizeSuggestion(raw, r, vault).tags;
      if (!tags.length) return new Notice("붙일 AI 태그가 없어요.");
      await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
        f.my_tags ??= mergeTags(f.tags, []);
        f.ai_tags = tags;
        f.tags = mergeTags(f.my_tags, tags);
      });
      new Notice(`AI 태그: ${tags.map((t) => `#${t}`).join(" ")}`);
    } catch (e) {
      new Notice(`AI 태그 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private async syncAll() {
    let changed = 0;
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (await this.sync(file)) changed++;
    }
    new Notice(changed ? `속성 동기화: ${changed}개 노트를 고쳤어요.` : "속성 동기화: 모두 이미 맞아요.");
  }

  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as Partial<MarginaliaSettings>);
  }
}

/** Declarative settings (Obsidian 1.13+): rendered and indexed for settings search by Obsidian. */
class MarginaliaSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: MarginaliaPlugin) {
    super(app, plugin);
  }

  /** A masked input that reads/writes the key's secret directly — no "add secret" dialog. */
  private keyField(key: keyof ApiKeys, name: string): SettingDefinition {
    const id = SECRET_IDS[key];
    return {
      name,
      render: (setting) => {
        setting.addText((t) => {
          t.inputEl.type = "password";
          t.setValue(this.app.secretStorage.getSecret(id) ?? "").onChange((v) =>
            this.app.secretStorage.setSecret(id, v.trim()),
          );
        });
      },
    };
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: "저장 폴더",
        desc: "기록과 엔티티 노트가 만들어질 vault 내 폴더",
        control: { type: "folder", key: "root", defaultValue: DEFAULT_SETTINGS.root },
      },
      {
        type: "group",
        heading: "Kakao developers - 책",
        items: [this.keyField("kakao", "REST API 키")],
      },
      {
        type: "group",
        heading: "Spotify for Developers - 노래",
        items: [
          this.keyField("spotifyId", "Client ID"),
          this.keyField("spotifySecret", "Client secret"),
        ],
      },
      {
        type: "group",
        heading: "TMDB - 영상",
        items: [
          this.keyField("tmdb", "API 읽기 액세스 토큰"),
          this.keyField("tmdbApiKey", "API 키"),
        ],
      },
      {
        type: "group",
        heading: "IGDB - 게임",
        items: [
          this.keyField("igdbId", "Client ID"),
          this.keyField("igdbSecret", "Client Secret"),
        ],
      },
      {
        type: "group",
        heading: "OpenAI - AI",
        items: [this.keyField("openaiKey", "Secret key")],
      },
      {
        type: "group",
        heading: "Google Gemini - YouTube",
        items: [this.keyField("geminiKey", "API 키")],
      },
    ];
  }
}

import { AbstractInputSuggest, App, FuzzySuggestModal, Modal, Notice, Setting, TFile, moment } from "obsidian";
import { type AiSuggestion, buildAiInput, parseKind, isYoutube, mergeEntities, normalizeSuggestion } from "./ai";
import { detect, imageExt } from "./detect";
import { aiClassify, aiSuggest, aiTipSummary, analyze, enrich, fetchImage, fetchRecord, hasTmdb, searchBooks, searchGames, searchScreen, searchSongs } from "./fetch";
import { mergeTags, normalizeTags, summarySection } from "./render";
import type { Analysis, ApiKeys, RecordData, RecordType, UserInput } from "./types";
import { aiContext, bookNotes, collectTags, recordPath, saveImage, saveQuote, saveRecord } from "./vault";

export interface Ctx {
  root: string;
  keys: ApiKeys;
}

const KINDS: Record<RecordType, string> = {
  song: "노래",
  video: "영상",
  book: "책",
  meme: "짤",
  tip: "팁",
  diary: "일기",
  link: "링크",
  game: "게임",
};
/** Kinds you can switch to when the detected one is wrong (링크 only comes from a URL). */
const PICKABLE: RecordType[] = ["song", "video", "book", "game", "meme", "tip"];
type SearchKind = "song" | "video" | "book" | "game";
/** What a record can be switched to in the details step (링크 needs a URL). */
const SWITCHABLE: RecordType[] = ["song", "video", "book", "game", "meme", "tip", "link"];

const today = () => moment().format("YYYY-MM-DD");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Autocompletes the typed text from existing vault tags. */
class TagSuggest extends AbstractInputSuggest<string> {
  constructor(
    app: App,
    input: HTMLInputElement,
    private tags: string[],
    private onPick: (tag: string) => void,
  ) {
    super(app, input);
  }
  getSuggestions(query: string): string[] {
    const q = query.trim().replace(/^#/, "").toLowerCase();
    return this.tags.filter((t) => t.toLowerCase().includes(q)).slice(0, 20);
  }
  renderSuggestion(tag: string, el: HTMLElement) {
    el.setText(`#${tag}`);
  }
  selectSuggestion(tag: string) {
    this.onPick(tag);
    this.close();
  }
}

/**
 * Tags as chips next to the name, like the AI tags: type and press Enter or ",", or pick an existing tag.
 * Clicking a chip (or Backspace on an empty input) removes it. `onChange` gets them comma-joined.
 */
function addTagField(app: App, el: HTMLElement, onChange: (v: string) => void, name = "태그") {
  const tags: string[] = [];
  let input: HTMLInputElement | undefined;
  let row: HTMLElement | undefined;
  const emit = () => onChange([...tags, input?.value ?? ""].join(","));
  const render = () => {
    if (!row) return;
    row.empty();
    for (const t of tags) {
      const c = row.createSpan({ text: `#${t} ×`, cls: "omm-chip" });
      c.onclick = () => {
        tags.remove(t);
        render();
        emit();
      };
    }
  };
  const add = (raw: string, rest = "") => {
    for (const t of normalizeTags(raw)) if (!tags.includes(t)) tags.push(t);
    if (input) input.value = rest;
    render();
    emit();
  };

  const setting = new Setting(el).setName(name).addText((t) => {
    const i = (input = t.inputEl);
    t.onChange((v) => {
      const cut = v.lastIndexOf(",");
      if (cut >= 0) add(v.slice(0, cut), v.slice(cut + 1).trimStart());
      else emit();
    });
    i.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        // Deferred so a picked suggestion (which clears the input) wins over the typed text.
        window.setTimeout(() => i.value.trim() && add(i.value));
      } else if (e.key === "Backspace" && !i.value && tags.length) {
        tags.pop();
        render();
        emit();
      }
    });
    new TagSuggest(app, i, collectTags(app), (tag) => add(tag));
  });
  // Chips sit right after the name, like the "AI 태그" row.
  setting.nameEl.addClass("omm-tag-name");
  row = setting.nameEl.createSpan("omm-my-tags");
  render();
}

type Accepted = Omit<AiSuggestion, "tags" | "song"> & { aiTags: string[] };
const NOTHING: Accepted = { aiTags: [], entities: [], aliases: {}, related: [] };

/**
 * AI suggestions for one record, shown as chips. Everything starts accepted; tapping a chip
 * switches it off. Only `accepted()` reaches the note.
 */
class AiPanel {
  readonly el = createDiv("omm-ai");
  private s: AiSuggestion | null = null;
  /** Gemini's tags once it has watched the video; they replace OpenAI's. */
  private videoTags: string[] | null = null;
  private watching = false;
  private error = "";
  private off = new Set<string>();
  private seq = 0;
  private job: Promise<void> = Promise.resolve();
  busy = false;

  /** `watch`: Gemini watching the YouTube video. It can take minutes, so nothing waits for it. */
  constructor(
    private app: App,
    private ctx: Ctx,
    private onSong?: (song: { title: string; artist: string }) => void,
    private watch?: () => Promise<Analysis | null>,
  ) {}

  run(r: RecordData, memo: string): Promise<void> {
    this.clear();
    const key = this.ctx.keys.openaiKey;
    if (!key && !this.watch) {
      this.el.setText("설정에서 OpenAI Secret key를 넣으면 AI 추천을 받을 수 있어요.");
      return this.job;
    }
    const seq = this.seq;
    const vault = aiContext(this.app, this.ctx.root);
    if (this.watch) {
      this.watching = true;
      this.watch()
        .then(
          (v) => seq === this.seq && v && (this.videoTags = v.tags),
          () => undefined, // Gemini failed → keep OpenAI's tags; the "AI 요약" row shows the error
        )
        .finally(() => {
          if (seq !== this.seq) return;
          this.watching = false;
          this.render();
        });
    }
    if (!key) {
      this.s = normalizeSuggestion({}, r, vault);
      this.render();
      return this.job;
    }
    this.busy = true;
    this.el.setText("AI 추천 중…");
    this.job = aiSuggest(key, buildAiInput(r, memo, vault))
      .then((raw) => {
        if (seq !== this.seq) return; // a newer run or the AI switch superseded this one
        this.s = normalizeSuggestion(raw, r, vault);
        this.render();
      })
      .catch((e: unknown) => {
        if (seq !== this.seq) return;
        this.error = `AI 추천 실패: ${errMsg(e)}`;
        this.s = normalizeSuggestion({}, r, vault);
        this.render();
      })
      .finally(() => seq === this.seq && (this.busy = false));
    return this.job;
  }

  /** Resolves once the latest OpenAI run has finished (not Gemini). */
  settled(): Promise<void> {
    return this.job;
  }

  clear() {
    this.seq++;
    this.busy = false;
    this.watching = false;
    this.s = null;
    this.videoTags = null;
    this.error = "";
    this.off.clear();
    this.el.empty();
  }

  private tags(): string[] {
    return this.videoTags ?? this.s?.tags ?? [];
  }

  accepted(): Accepted {
    const s = this.s;
    if (!s) return NOTHING;
    const on = (id: string) => !this.off.has(id);
    return {
      aiTags: this.tags().filter((n) => on(`tag:${n}`)),
      entities: s.entities.filter((e) => on(`ent:${e.name}`)),
      aliases: Object.fromEntries(Object.entries(s.aliases).filter(([n]) => on(`alias:${n}`))),
      related: s.related.filter((t) => on(`rel:${t}`)),
    };
  }

  private render() {
    const s = this.s;
    if (!s) return;
    this.el.empty();
    const row = (label: string, chips: [id: string, text: string][]) => {
      if (!chips.length) return;
      const r = this.el.createDiv("omm-ai-row");
      r.createSpan({ text: label, cls: "omm-ai-label" });
      for (const [id, text] of chips) {
        const c = r.createSpan({ text, cls: "omm-chip" });
        c.onclick = () => {
          if (this.off.has(id)) this.off.delete(id);
          else this.off.add(id);
          c.toggleClass("is-off", this.off.has(id));
        };
      }
    };
    if (this.error) this.el.createDiv({ text: this.error });
    row("AI 태그", this.tags().map((t) => [`tag:${t}`, `#${t}`]));
    row("엔티티", s.entities.map((e) => [`ent:${e.name}`, e.name]));
    row("같은 대상", Object.entries(s.aliases).map(([n, ex]) => [`alias:${n}`, `${n} = ${ex}`]));
    row("관련 노트", s.related.map((t) => [`rel:${t}`, t]));
    const song = s.song;
    if (song && this.onSong) {
      new Setting(this.el)
        .setName(`노래로 기록할까요? ${song.artist} - ${song.title}`)
        .addButton((b) => b.setButtonText("노래로 기록").onClick(() => this.onSong?.(song)));
    }
    if (this.watching) this.el.createDiv({ text: "영상 분석 중… 저장해도 끝나면 노트에 반영돼요.", cls: "omm-sub" });
    if (!this.el.hasChildNodes()) this.el.setText("AI 추천이 없어요.");
  }
}

/**
 * "AI 요약" switch for YouTube links (off by default, needs a Gemini key). Turning it on watches the video
 * right away and previews the summary; saving doesn't wait for it.
 */
function addSummary(el: HTMLElement, summarize: (() => Promise<string[] | null>) | undefined, empty: string) {
  let on = !!summarize; // on by default whenever it can run
  let seq = 0;
  const status = createDiv("omm-ai omm-summary");
  const update = () => {
    const id = ++seq; // a newer switch flip supersedes a preview still running
    status.empty();
    if (!on || !summarize) return;
    status.setText("AI 요약 중… 저장해도 끝나면 노트에 반영돼요.");
    summarize().then(
      (lines) => {
        if (id === seq) status.setText(lines?.length ? lines.map((l) => `- ${l}`).join("\n") : empty);
      },
      (e: unknown) => {
        if (id === seq) status.setText(`AI 요약 실패: ${errMsg(e)}`);
      },
    );
  };
  new Setting(el).setName("AI 요약").addToggle((t) =>
    t
      .setValue(on)
      .setDisabled(!summarize)
      .onChange((v) => {
        on = v;
        update();
      }),
  );
  el.appendChild(status);
  update();
  return { on: () => on };
}

/** "AI 사용" switch (+ re-run button) followed by the suggestion panel. */
function addAiSection(el: HTMLElement, panel: AiPanel, initial: boolean, onToggle: (on: boolean) => void, rerun: () => void) {
  new Setting(el)
    .setName("AI 사용")
    .addToggle((t) => t.setValue(initial).onChange(onToggle))
    .addExtraButton((b) => b.setIcon("refresh-cw").setTooltip("메모까지 반영해 다시 추천").onClick(rerun));
  el.appendChild(panel.el);
}

export class AddModal extends Modal {
  constructor(
    app: App,
    private ctx: Ctx,
    /** Text handed over from outside (the obsidian:// link), looked up right away. */
    private initial = "",
  ) {
    super(app);
  }

  /** What was last typed, so "뒤로" from the details step brings it back. */
  private typed = this.initial;

  onOpen() {
    this.titleEl.setText("oh-my-marginalia - 기록 추가");
    this.renderInput();
  }

  /**
   * Step 1: a URL or any text. A URL decides the kind itself; for text, AI picks the kind
   * (song/video/book/game search). The kind chips switch it. `start` opens a kind right away.
   */
  private renderInput(start?: { kind: RecordType; query: string }) {
    const el = this.contentEl;
    el.empty();
    let text = this.typed;
    let seq = 0;

    const run = async () => {
      this.typed = text;
      const input = detect(text);
      if (input.kind === "query" && !input.text) return;
      const id = ++seq;
      if (input.kind === "image") return show("meme");
      if (input.kind !== "query") {
        mark(undefined);
        body.setText("불러오는 중…");
        try {
          return this.renderDetails(await fetchRecord(input, this.ctx.keys));
        } catch (e) {
          return body.setText(`불러오기 실패: ${errMsg(e)}`);
        }
      }
      const key = this.ctx.keys.openaiKey;
      if (!key) return askKind("종류를 골라 주세요. (설정에서 OpenAI 키를 넣으면 AI가 골라 줘요)");
      mark(undefined);
      body.setText("AI가 종류를 고르는 중…");
      try {
        const k = parseKind(await aiClassify(key, input.text), input.text);
        if (id !== seq) return; // a newer input or a chip superseded this one
        if (!k) return askKind("종류를 골라 주세요.");
        show(k.kind, k.query);
      } catch (e) {
        if (id === seq) askKind(`AI 추천 실패: ${errMsg(e)} · 종류를 골라 주세요.`);
      }
    };

    new Setting(el)
      .setName("URL 또는 검색어")
      .addText((t) => {
        t.setPlaceholder("곡·영상·책·게임 제목, 팁 또는 URL").setValue(text).onChange((v) => (text = v));
        t.inputEl.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.isComposing) void run();
        });
        window.setTimeout(() => t.inputEl.focus());
      })
      .addButton((b) => b.setButtonText("가져오기").setCta().onClick(run));

    const chips = new Map<RecordType, HTMLElement>();
    // Kind chips only appear when AI can't pick the kind; otherwise the details step's 분류 switches it.
    const row = el.createDiv("omm-ai-row omm-kinds");
    row.hide();
    for (const k of PICKABLE) {
      const c = row.createSpan({ text: KINDS[k], cls: "omm-chip is-off" });
      c.onclick = () => {
        this.typed = text;
        show(k);
      };
      chips.set(k, c);
    }
    const mark = (kind?: RecordType) => chips.forEach((c, k) => c.toggleClass("is-off", k !== kind));
    const body = el.createDiv("omm-results");
    const askKind = (msg: string) => {
      row.show();
      body.setText(msg);
    };

    /** Opens the step for a kind; `query` is AI's cleaned-up search words. */
    const show = (kind: RecordType, query = text.trim()) => {
      seq++;
      mark(kind);
      body.empty();
      const input = detect(text);
      if (kind === "meme") return this.renderMemeForm(body, input.kind === "image" ? input.url : "");
      if (kind === "tip") return this.renderTip(body, text.trim(), query);
      if (kind === "link" || kind === "diary") return;
      void this.search(kind, query, body);
    };
    if (start) show(start.kind, start.query);
    else if (this.initial) {
      this.initial = "";
      void run();
    }
  }

  private async search(kind: SearchKind, q: string, results: HTMLElement) {
    if (!q || detect(q).kind !== "query") return results.setText("제목을 넣어 주세요.");
    const keys = this.ctx.keys;
    if (kind === "video" && !hasTmdb(keys)) {
      return results.setText("영상 검색은 설정에서 TMDB 토큰이나 API 키를 넣어야 해요. 넷플릭스 URL은 없어도 돼요.");
    }
    results.setText("불러오는 중…");
    try {
      const list =
        kind === "song"
          ? await searchSongs(q, keys)
          : kind === "book"
            ? await searchBooks(q, keys)
            : kind === "game"
              ? await searchGames(q, keys)
              : await searchScreen(q, keys);
      results.empty();
      if (!list.length) results.setText("검색 결과가 없어요.");
      for (const r of list) {
        const row = results.createDiv("omm-result");
        if (r.cover) row.createEl("img", { attr: { src: r.cover } });
        const info = row.createDiv();
        info.createDiv({ text: r.title, cls: "omm-title" });
        info.createDiv({ text: subtitle(r), cls: "omm-sub" });
        row.onclick = () => void this.pick(r, results);
      }
    } catch (e) {
      results.setText(`불러오기 실패: ${errMsg(e)}`);
    }
  }

  private async pick(r: RecordData, status: HTMLElement) {
    status.setText("불러오는 중…");
    try {
      this.renderDetails(await enrich(r, this.ctx.keys));
    } catch {
      this.renderDetails(r); // details are optional — keep the search result as is
    }
  }

  /** Step 2: my tags + memo, with AI suggestions fetched automatically. */
  private renderDetails(r: RecordData, initialMemo = "") {
    const el = this.contentEl;
    el.empty();
    let tags = "";
    let memo = initialMemo;
    let ai = true;
    let wish = false;
    const youtube = (r.type === "link" || r.type === "meme" || r.type === "tip") && r.url && isYoutube(r.url) ? { ...r, url: r.url } : undefined;
    const gemini = this.ctx.keys.geminiKey;
    // One Gemini call per video, shared by the AI tags and "AI 요약"; a failed call can be retried.
    let video: Promise<Analysis | null> | undefined;
    let watched: Analysis | null | undefined; // undefined until Gemini has answered
    const watch =
      youtube && gemini
        ? () =>
            (video ??= analyze(gemini, youtube, aiContext(this.app, this.ctx.root).tags).then(
              (res) => (watched = res),
              (e: unknown) => {
                video = undefined;
                throw e;
              },
            ))
        : undefined;
    const panel = new AiPanel(this.app, this.ctx, (song) => void this.toSong(song), watch);

    const head = el.createDiv("omm-result omm-head");
    if (r.cover) head.createEl("img", { attr: { src: r.cover } });
    const info = head.createDiv();
    info.createDiv({ text: r.title, cls: "omm-title" });
    const facts = info.createDiv("omm-facts");
    for (const [label, value] of details(r)) {
      facts.createSpan({ text: label, cls: "omm-fact-label" });
      facts.createSpan({ text: value });
    }

    new Setting(el).setName("분류").addDropdown((d) =>
      d
        .addOptions(Object.fromEntries(SWITCHABLE.map((k) => [k, KINDS[k]])))
        .setValue(r.type)
        .onChange((v) => this.switchKind(r, v as RecordType)),
    );
    addTagField(this.app, el, (v) => (tags = v), "내 태그");
    new Setting(el).setName("메모").addTextArea((t) => t.setValue(memo).onChange((v) => (memo = v)));
    new Setting(el).setName("Wishlist").addToggle((t) => t.setValue(wish).onChange((on) => (wish = on)));
    addAiSection(
      el,
      panel,
      ai,
      (on) => {
        ai = on;
        if (on) void panel.run(r, memo);
        else panel.clear();
      },
      () => ai && void panel.run(r, memo),
    );
    // 팁 without a video: OpenAI organizes it from the title and memo, again whenever the memo changed.
    const key = this.ctx.keys.openaiKey;
    let tipJob: { memo: string; p: Promise<string[]> } | undefined;
    const tipSummary =
      !youtube && r.type === "tip" && key
        ? () => {
            if (tipJob?.memo !== memo) {
              const p = aiTipSummary(key, r, memo);
              p.catch(() => tipJob?.p === p && (tipJob = undefined)); // a failed call can be retried
              tipJob = { memo, p };
            }
            return tipJob.p;
          }
        : undefined;
    const summary = youtube
      ? addSummary(el, watch && (() => watch().then((v) => v?.summary ?? null)), "영상을 보지 못해 요약이 없어요. (비공개·일부공개 영상 등)")
      : r.type === "tip"
        ? addSummary(el, tipSummary, "요약할 내용이 없어요. 메모에 내용을 붙여 넣으면 요약해요.")
        : undefined;
    new Setting(el)
      .addButton((b) => b.setButtonText("뒤로").onClick(() => this.renderInput()))
      .addButton((b) =>
        b
          .setButtonText("저장")
          .setCta()
          .onClick(async () => {
            if (ai && panel.busy) {
              b.setDisabled(true).setButtonText("AI 기다리는 중…");
              await panel.settled();
            }
            const a = ai ? panel.accepted() : NOTHING;
            const wantSummary = summary?.on() ?? false;
            let tipLines: string[] | undefined;
            if (wantSummary && tipSummary) {
              b.setDisabled(true).setButtonText("AI 요약 기다리는 중…");
              tipLines = await tipSummary().catch(() => undefined);
            }
            // Gemini still watching: save now, and let it fill in the note when it is done.
            const later = video && watched === undefined && (ai || wantSummary) ? video : undefined;
            const file = await this.save(
              mergeEntities(r, a.entities),
              {
                myTags: normalizeTags(tags),
                aiTags: a.aiTags,
                memo,
                related: a.related,
                created: today(),
                ai,
                wish,
                summary: wantSummary ? (tipLines ?? watched?.summary) : undefined,
              },
              a.aliases,
            );
            if (file && later) void this.applyLater(file, later, ai, wantSummary);
          }),
      );
    void panel.run(r, memo);
  }

  /**
   * The user says it's another kind. A URL record can just become a link or a meme (same page);
   * otherwise look the title up as the new kind.
   */
  private switchKind(r: RecordData, kind: RecordType) {
    if (kind === "link" || kind === "meme" || kind === "tip") {
      if (r.url) return this.renderDetails({ ...r, type: kind });
      if (kind === "link") return new Notice("링크는 URL로만 기록할 수 있어요.");
    }
    this.typed = kind === "meme" ? "" : r.title;
    this.renderInput({ kind, query: this.typed });
  }

  /**
   * 팁 from text: the typed text is the tip itself, so it becomes the memo and AI's short title the title.
   * A tip from a URL goes through the URL's details instead (분류 → 팁).
   */
  private renderTip(el: HTMLElement, typed: string, title: string) {
    if (!typed) return el.setText("팁을 적거나 URL을 넣어 주세요.");
    this.renderDetails({ type: "tip", title: title || typed, fields: {}, entities: [] }, typed);
  }

  /** YouTube MV → the same song on Spotify, recorded as a song instead of a link. */
  private async toSong(song: { title: string; artist: string }) {
    try {
      const hit = (await searchSongs(`${song.artist} ${song.title}`, this.ctx.keys))[0];
      if (!hit) return new Notice("Spotify에서 찾지 못했어요.");
      this.renderDetails(await enrich(hit, this.ctx.keys));
    } catch (e) {
      new Notice(`노래 검색 실패: ${errMsg(e)}`);
    }
  }

  /** 짤: an image from a URL or a local file, saved into the vault. */
  private renderMemeForm(el: HTMLElement, initialUrl: string) {
    let url = initialUrl;
    let file: File | undefined;
    let title = "";
    let tags = "";
    let memo = "";

    new Setting(el).setName("이미지 URL").addText((t) => t.setValue(url).onChange((v) => (url = v.trim())));
    const picker = el.createEl("input", { type: "file", cls: "omm-hidden", attr: { accept: "image/*" } });
    const fileSetting = new Setting(el)
      .setName("또는 이미지 파일")
      .addButton((b) => b.setButtonText("파일 선택").onClick(() => picker.click()));
    picker.onchange = () => {
      file = picker.files?.[0];
      fileSetting.setDesc(file?.name ?? "");
    };
    new Setting(el).setName("제목").setDesc("비우면 파일 이름이나 시각으로 정해져요").addText((t) => t.onChange((v) => (title = v)));
    addTagField(this.app, el, (v) => (tags = v));
    new Setting(el).setName("메모").addTextArea((t) => t.onChange((v) => (memo = v)));
    new Setting(el).addButton((b) =>
      b
        .setButtonText("저장")
        .setCta()
        .onClick(async () => {
          try {
            let image: { data: ArrayBuffer; ext: string };
            if (file) image = { data: await file.arrayBuffer(), ext: imageExt(file.name, file.type) };
            else if (url) image = await fetchImage(url);
            else return new Notice("이미지 URL이나 파일을 넣어 주세요.");

            const fallback = file?.name.replace(/\.[^.]+$/, "") || `짤 ${moment().format("YYYY-MM-DD HHmmss")}`;
            const r: RecordData = {
              type: "meme",
              title: title.trim() || fallback,
              url: file ? undefined : url,
              fields: {},
              entities: [],
            };
            if (this.app.vault.getAbstractFileByPath(recordPath(this.ctx.root, r))) {
              return new Notice("같은 제목의 짤이 이미 있어요. 제목을 바꿔 주세요.");
            }
            r.cover = await saveImage(this.app, this.ctx.root, r.title, image.ext, image.data);
            await this.save(r, { myTags: normalizeTags(tags), memo, created: today(), ai: true });
          } catch (e) {
            new Notice(`저장 실패: ${errMsg(e)}`);
          }
        }),
    );
  }

  /** Returns the new note, or undefined when it already existed or saving failed. */
  private async save(r: RecordData, u: UserInput, aliases?: Record<string, string>): Promise<TFile | undefined> {
    try {
      const { file, existed } = await saveRecord(this.app, this.ctx.root, r, u, aliases);
      if (existed) new Notice("이미 기록된 항목이라 기존 노트를 열었어요.");
      this.close();
      await this.app.workspace.getLeaf().openFile(file);
      return existed ? undefined : file;
    } catch (e) {
      new Notice(`저장 실패: ${errMsg(e)}`);
    }
  }

  /** Gemini answered after the note was saved: swap in its tags and append the summary. */
  private async applyLater(file: TFile, job: Promise<Analysis | null>, tags: boolean, summary: boolean) {
    try {
      const res = await job;
      if (!res) {
        if (summary) new Notice(`영상을 보지 못해 AI 요약이 없어요: ${file.basename}`);
        return;
      }
      if (tags && res.tags.length) {
        await this.app.fileManager.processFrontMatter(file, (f: Record<string, unknown>) => {
          f.ai_tags = res.tags;
          f.tags = mergeTags(f.my_tags, res.tags);
        });
      }
      if (summary && res.summary.length) {
        await this.app.vault.process(file, (text) => `${text.trimEnd()}\n\n${summarySection(res.summary)}\n`);
      }
      new Notice(`AI 분석을 노트에 반영했어요: ${file.basename}`);
    } catch (e) {
      new Notice(`AI 분석 실패 (${file.basename}): ${errMsg(e)}`);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

const ENTITY_LABEL: Record<string, string> = {
  artists: "아티스트",
  authors: "저자",
  translators: "번역",
  directors: "감독",
  creators: "제작",
  cast: "출연",
  genres: "장르",
  channel: "채널",
  site: "사이트",
  platforms: "플랫폼",
  people: "인물",
};
const FORMAT_LABEL: Record<string, string> = { movie: "영화", series: "시리즈", video: "동영상", article: "글" };

/** Labelled rows for the details header: who made it, what it is, when. */
function details(r: RecordData): [label: string, value: string][] {
  const rows: [string, string][] = r.entities
    .filter((e) => e.names.length)
    .map((e) => [ENTITY_LABEL[e.key] ?? e.key, e.names.join(", ")]);
  const f = r.fields;
  if (f.format) rows.unshift(["형식", FORMAT_LABEL[String(f.format)] ?? String(f.format)]);
  if (f.album) rows.push(["앨범", String(f.album)]);
  if (f.publisher) rows.push(["출판사", String(f.publisher)]);
  if (f.developer) rows.push(["개발사", String(f.developer)]);
  if (f.published) rows.push(["출간", String(f.published)]);
  if (f.released) {
    rows.push([r.type === "song" ? "발매" : r.type === "game" ? "출시" : f.format === "series" ? "방영" : "개봉", String(f.released)]);
  }
  return rows;
}

/** Entities, plus format/publisher/year so movies vs series and book editions can be told apart. */
function subtitle(r: RecordData): string {
  const year = String(r.fields.published ?? r.fields.released ?? "").slice(0, 4);
  const format = r.type === "video" ? FORMAT_LABEL[String(r.fields.format)] : undefined;
  return [format, ...r.entities.flatMap((e) => e.names), r.fields.developer, r.fields.publisher, year].filter(Boolean).join(" · ");
}

class BookPicker extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private onPick: (f: TFile) => void,
  ) {
    super(app);
    this.setPlaceholder("문장을 기록할 책 선택");
  }
  getItems() {
    return bookNotes(this.app);
  }
  getItemText(f: TFile) {
    return f.basename;
  }
  onChooseItem(f: TFile) {
    this.onPick(f);
  }
}

class QuoteModal extends Modal {
  constructor(
    app: App,
    private root: string,
    private book: TFile,
  ) {
    super(app);
  }

  onOpen() {
    this.titleEl.setText(`문장 기록 · ${this.book.basename}`);
    const el = this.contentEl;
    let text = "";
    let page = "";
    let tags = "";
    let memo = "";
    new Setting(el).setName("문장").addTextArea((t) => {
      t.inputEl.rows = 5;
      t.onChange((v) => (text = v));
      window.setTimeout(() => t.inputEl.focus());
    });
    new Setting(el).setName("페이지").addText((t) => t.onChange((v) => (page = v.trim())));
    addTagField(this.app, el, (v) => (tags = v));
    new Setting(el).setName("메모").addTextArea((t) => t.onChange((v) => (memo = v)));
    new Setting(el).addButton((b) =>
      b
        .setButtonText("저장")
        .setCta()
        .onClick(async () => {
          if (!text.trim()) return new Notice("문장을 입력해 주세요.");
          try {
            await saveQuote(this.app, this.root, {
              text,
              book: this.book.basename,
              page: page || undefined,
              tags: normalizeTags(tags),
              memo,
              created: today(),
              consumed: today(),
            });
            new Notice("문장을 저장했어요.");
            this.close();
          } catch (e) {
            new Notice(`저장 실패: ${errMsg(e)}`);
          }
        }),
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}

/** Uses the active note if it is a book, otherwise asks which book. */
export function openQuoteFlow(app: App, root: string) {
  const active = app.workspace.getActiveFile();
  if (active && app.metadataCache.getFileCache(active)?.frontmatter?.type === "book") {
    return new QuoteModal(app, root, active).open();
  }
  if (!bookNotes(app).length) return new Notice("먼저 책을 기록해 주세요.");
  new BookPicker(app, (f) => new QuoteModal(app, root, f).open()).open();
}

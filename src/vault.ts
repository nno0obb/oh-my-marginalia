import { App, TFile, TFolder, Vault, getAllTags, normalizePath } from "obsidian";
import type { AiVaultContext } from "./ai";
import { FOLDERS, quoteFileName, recordFileName, renderQuote, renderRecord, sanitizeFileName } from "./render";
import type { EntityKind, QuoteInput, RecordData, UserInput } from "./types";

async function ensureFolder(app: App, path: string) {
  let cur = "";
  for (const part of path.split("/")) {
    cur = cur ? `${cur}/${part}` : part;
    if (!(app.vault.getAbstractFileByPath(cur) instanceof TFolder)) await app.vault.createFolder(cur);
  }
}

/** Looks up an entity note by file name or alias, only inside `<root>/Entities`. */
function findEntity(app: App, root: string, name: string): TFile | undefined {
  const folder = app.vault.getFolderByPath(`${root}/Entities`);
  if (!folder) return undefined;
  const lower = name.toLowerCase();
  const safe = sanitizeFileName(name).toLowerCase();
  let found: TFile | undefined;
  Vault.recurseChildren(folder, (f) => {
    if (found || !(f instanceof TFile) || f.extension !== "md") return;
    const b = f.basename.toLowerCase();
    const aliases: unknown = app.metadataCache.getFileCache(f)?.frontmatter?.aliases;
    if (
      b === lower ||
      b === safe ||
      (Array.isArray(aliases) && aliases.some((a) => String(a).toLowerCase() === lower))
    ) {
      found = f;
    }
  });
  return found;
}

/** Returns the basename of an existing or newly created entity note. */
async function ensureEntity(app: App, root: string, kind: EntityKind, name: string): Promise<string> {
  const found = findEntity(app, root, name);
  if (found) return found.basename;
  const folder = `${root}/Entities/${kind}`;
  await ensureFolder(app, folder);
  const safe = sanitizeFileName(name);
  const alias = safe !== name ? `aliases:\n  - ${JSON.stringify(name)}\n` : "";
  await app.vault.create(normalizePath(`${folder}/${safe}.md`), `---\ntype: entity\nkind: ${kind}\n${alias}---\n`);
  return safe;
}

/** `<folder>/<base>.<ext>`, or `<base> (2).<ext>`, ... if taken. */
function availablePath(app: App, folder: string, base: string, ext: string): string {
  let path = normalizePath(`${folder}/${base}.${ext}`);
  for (let i = 2; app.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${folder}/${base} (${i}).${ext}`);
  return path;
}

export function recordPath(root: string, r: RecordData): string {
  return normalizePath(`${root}/${FOLDERS[r.type]}/${recordFileName(r)}.md`);
}

/** Saves a meme image under `<root>/Memes/images` and returns its vault path. */
export async function saveImage(app: App, root: string, base: string, ext: string, data: ArrayBuffer): Promise<string> {
  const folder = `${root}/${FOLDERS.meme}/images`;
  await ensureFolder(app, folder);
  const path = availablePath(app, folder, sanitizeFileName(base), ext);
  await app.vault.createBinary(path, data);
  return path;
}

async function addAlias(app: App, file: TFile, alias: string) {
  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const aliases = Array.isArray(fm.aliases) ? (fm.aliases as unknown[]).map(String) : [];
    if (!aliases.includes(alias)) fm.aliases = [...aliases, alias];
  });
}

/**
 * Creates the record note (and its entity notes). If it already exists, returns the existing file.
 * `aliases` maps a new spelling to an existing entity (IU → 아이유): the record links the existing
 * note and the new spelling is added to its aliases, so the graph doesn't split.
 */
export async function saveRecord(
  app: App,
  root: string,
  r: RecordData,
  u: UserInput,
  aliases: Record<string, string> = {},
): Promise<{ file: TFile; existed: boolean }> {
  const folder = `${root}/${FOLDERS[r.type]}`;
  const path = recordPath(root, r);
  const existing = app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) return { file: existing, existed: true };

  const links: Record<string, string[]> = {};
  for (const e of r.entities) {
    links[e.key] = [];
    for (const n of e.names.filter(Boolean)) {
      const target = aliases[n] ? findEntity(app, root, aliases[n]) : undefined;
      if (target) {
        await addAlias(app, target, n);
        links[e.key].push(target.basename);
      } else {
        links[e.key].push(await ensureEntity(app, root, e.kind, n));
      }
    }
  }
  await ensureFolder(app, folder);
  return { file: await app.vault.create(path, renderRecord(r, links, u)), existed: false };
}

export async function saveQuote(app: App, root: string, q: QuoteInput): Promise<TFile> {
  const folder = `${root}/${FOLDERS.quote}`;
  await ensureFolder(app, folder);
  return app.vault.create(availablePath(app, folder, quoteFileName(q.text), "md"), renderQuote(q));
}

export function bookNotes(app: App): TFile[] {
  return app.vault
    .getMarkdownFiles()
    .filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.type === "book");
}

const LIMIT = 300;

/** Vault data offered to AI: tags, entity names and record titles — skipping notes marked `ai: false`. */
export function aiContext(app: App, root: string): AiVaultContext {
  const folder = app.vault.getFolderByPath(root);
  const ctx: AiVaultContext = { tags: [], entities: {}, titles: [] };
  if (!folder) return ctx;
  const tags = new Set<string>();
  const records: TFile[] = [];
  Vault.recurseChildren(folder, (f) => {
    if (!(f instanceof TFile) || f.extension !== "md") return;
    const cache = app.metadataCache.getFileCache(f);
    const fm = cache?.frontmatter;
    if (!fm || fm.ai === false) return;
    if (fm.type === "entity") {
      const kind = fm.kind as EntityKind;
      (ctx.entities[kind] ??= []).push(f.basename);
      return;
    }
    records.push(f);
    for (const t of getAllTags(cache) ?? []) tags.add(t.replace(/^#/, ""));
  });
  ctx.tags = [...tags].slice(0, LIMIT);
  ctx.titles = records
    .sort((a, b) => b.stat.mtime - a.stat.mtime)
    .slice(0, LIMIT)
    .map((f) => f.basename);
  for (const k of Object.keys(ctx.entities) as EntityKind[]) ctx.entities[k] = ctx.entities[k]?.slice(0, LIMIT);
  return ctx;
}

export function collectTags(app: App): string[] {
  const tags = new Set<string>();
  for (const f of app.vault.getMarkdownFiles()) {
    const cache = app.metadataCache.getFileCache(f);
    if (cache) for (const t of getAllTags(cache) ?? []) tags.add(t.replace(/^#/, ""));
  }
  return [...tags].sort();
}

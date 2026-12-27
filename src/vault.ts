import { App, TFile, TFolder, Vault, getAllTags, getFrontMatterInfo, normalizePath, parseYaml } from "obsidian";
import type { AiVaultContext } from "./ai";
import { DEFAULT_BODIES, FOLDERS, nextQuoteNumber, quoteFileName, recordFileName, renderQuote, renderRecord, sanitizeFileName, type Template } from "./render";
import type { EntityKind, QuoteInput, RecordData, UserInput } from "./types";

/** `<root>/<path>`; root "" is the vault itself. */
const inRoot = (root: string, path: string) => (root ? `${root}/${path}` : path);

/** Template files (`<type>_template.md`) are never records, even when they sit under the root (root = vault). */
export const isTemplate = (f: TFile) => f.basename.endsWith("_template");

/** Folders starting with "_" (`_templates`, `_inbox`, …) are the vault's backstage: not published, never records. */
export const isBackstage = (f: TFile) => f.path.split("/").some((p) => p.startsWith("_"));

/** Templates and backstage files are left out of record handling and AI context. */
export const isSkipped = (f: TFile) => isTemplate(f) || isBackstage(f);

async function ensureFolder(app: App, path: string) {
  let cur = "";
  for (const part of path.split("/")) {
    cur = cur ? `${cur}/${part}` : part;
    if (!(app.vault.getAbstractFileByPath(cur) instanceof TFolder)) await app.vault.createFolder(cur);
  }
}

/** Looks up an entity note by file name or alias, only inside `<root>/Entities`. */
function findEntity(app: App, root: string, name: string): TFile | undefined {
  const folder = app.vault.getFolderByPath(inRoot(root, "Entities"));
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
  const folder = inRoot(root, `Entities/${kind}`);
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
  return normalizePath(inRoot(root, `${FOLDERS[r.type]}/${recordFileName(r)}.md`));
}

/** Saves a meme image under `<root>/Memes/images` and returns its vault path. */
export async function saveImage(app: App, root: string, base: string, ext: string, data: ArrayBuffer): Promise<string> {
  const folder = inRoot(root, `${FOLDERS.meme}/images`);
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
  const folder = inRoot(root, FOLDERS[r.type]);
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
  const tpl = await loadTemplate(app, r.type);
  await ensureFolder(app, folder);
  return { file: await app.vault.create(path, renderRecord(r, links, u, tpl)), existed: false };
}

export async function saveQuote(app: App, root: string, q: QuoteInput): Promise<TFile> {
  const folder = inRoot(root, FOLDERS.quote);
  const tpl = await loadTemplate(app, "quote");
  await ensureFolder(app, folder);
  const names = (app.vault.getFolderByPath(folder)?.children ?? []).filter((f) => f instanceof TFile).map((f) => f.basename);
  const name = quoteFileName(q.book, nextQuoteNumber(q.book, names));
  return app.vault.create(availablePath(app, folder, name, "md"), renderQuote(q, tpl));
}

/** The folder set in Obsidian's core Templates plugin, or "_templates" if none is set. */
async function templateFolder(app: App): Promise<string> {
  const path = `${app.vault.configDir}/templates.json`;
  try {
    const conf = JSON.parse(await app.vault.adapter.read(path)) as { folder?: unknown };
    if (typeof conf.folder === "string" && conf.folder.trim()) return normalizePath(conf.folder);
  } catch {
    // no templates.json yet: core Templates was never configured
  }
  return "_templates";
}

const templateName = (type: string) => `${type}_template.md`;

/** `<template folder>/<type>_template.md`, split into properties and body; undefined if there is none. */
async function loadTemplate(app: App, type: string): Promise<Template | undefined> {
  const file = app.vault.getFileByPath(normalizePath(`${await templateFolder(app)}/${templateName(type)}`));
  if (!file) return undefined;
  const text = await app.vault.cachedRead(file);
  const info = getFrontMatterInfo(text);
  const fm: unknown = info.exists ? parseYaml(info.frontmatter) : null;
  return {
    fm: fm && typeof fm === "object" ? (fm as Record<string, unknown>) : {},
    body: text.slice(info.contentStart),
  };
}

/**
 * Default templates. Record and quote templates are filled by this plugin; the diary one is for
 * Obsidian's core Templates ({{date}}), since diaries are written by hand.
 */
const DEFAULT_TEMPLATES: Record<string, string> = {
  song: DEFAULT_BODIES.record,
  video: DEFAULT_BODIES.record,
  book: DEFAULT_BODIES.record,
  link: DEFAULT_BODIES.record,
  tip: DEFAULT_BODIES.record,
  game: DEFAULT_BODIES.record,
  quote: DEFAULT_BODIES.quote,
  diary: "---\ntype: diary\ncreated: {{date}}\nmy_tags: []\nai_tags: []\n---\n\n\n\n## 감사\n\n- \n\n## Related\n\n- \n",
};

/** Writes the default templates that don't exist yet; returns the paths it created. */
export async function createDefaultTemplates(app: App): Promise<string[]> {
  const folder = await templateFolder(app);
  await ensureFolder(app, folder);
  const created: string[] = [];
  for (const [type, content] of Object.entries(DEFAULT_TEMPLATES)) {
    const path = normalizePath(`${folder}/${templateName(type)}`);
    if (app.vault.getAbstractFileByPath(path)) continue;
    await app.vault.create(path, content);
    created.push(path);
  }
  return created;
}

export function bookNotes(app: App): TFile[] {
  return app.vault
    .getMarkdownFiles()
    .filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.type === "book");
}

const LIMIT = 300;

/** Vault data offered to AI: tags, entity names and record titles — skipping notes marked `ai: false`. */
export function aiContext(app: App, root: string): AiVaultContext {
  const folder = root ? app.vault.getFolderByPath(root) : app.vault.getRoot();
  const ctx: AiVaultContext = { tags: [], entities: {}, titles: [] };
  if (!folder) return ctx;
  const tags = new Set<string>();
  const records: TFile[] = [];
  Vault.recurseChildren(folder, (f) => {
    if (!(f instanceof TFile) || f.extension !== "md" || isSkipped(f)) return;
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

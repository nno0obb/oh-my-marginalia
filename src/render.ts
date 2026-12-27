import type { QuoteInput, RecordData, RecordType, UserInput } from "./types";

export const FOLDERS: Record<RecordType | "quote", string> = {
  song: "Songs",
  video: "Videos",
  book: "Books",
  meme: "Memes",
  tip: "Tips",
  diary: "Diary",
  link: "Links",
  game: "Games",
  quote: "Quotes",
};

export function sanitizeFileName(name: string): string {
  const s = name
    .replace(/\?/g, "？") // full-width, so a title's question mark survives
    .replace(/[\\/:*"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  return s.slice(0, 100).trim() || "Untitled";
}

/** "새벽감성, #위로, 비 오는 날" → ["새벽감성", "위로", "비-오는-날"] */
export function normalizeTags(input: string): string[] {
  const tags = input
    .split(",")
    .map((t) => t.trim().replace(/^#/, "").replace(/\s+/g, "-"))
    .filter(Boolean);
  return [...new Set(tags)];
}

/** Songs include the artist to avoid collisions between same-titled tracks. */
export function recordFileName(r: RecordData): string {
  const artist = r.type === "song" ? r.entities.find((e) => e.key === "artists")?.names[0] : undefined;
  return sanitizeFileName(artist ? `${r.title} - ${artist}` : r.title);
}

/** `<book> - @001`: quotes are numbered per book, in the order they were saved. */
export function quoteFileName(book: string, n: number): string {
  return `${sanitizeFileName(book)} - @${String(n).padStart(3, "0")}`;
}

/** The number after the highest `<book> - @NNN` among `names` (file basenames). */
export function nextQuoteNumber(book: string, names: string[]): number {
  const prefix = `${sanitizeFileName(book)} - @`;
  const nums = names.filter((n) => n.startsWith(prefix)).map((n) => Number(n.slice(prefix.length))).filter(Number.isInteger);
  return Math.max(0, ...nums) + 1;
}

/** Union of my_tags and ai_tags — what `tags` should hold. Accepts raw frontmatter values. */
export function mergeTags(my: unknown, ai: unknown): string[] {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [v]);
  return normalizeTags([...list(my), ...list(ai)].filter((t): t is string => typeof t === "string").join(","));
}

/** Empty values are dropped, except keys in `keep`, which are written as `[]`. */
function frontmatter(fm: Record<string, unknown>, keep: string[] = []): string {
  const lines = ["---"];
  for (const [k, v] of Object.entries(fm)) {
    if (Array.isArray(v) && v.length === 0 && keep.includes(k)) {
      lines.push(`${k}: []`);
      continue;
    }
    if (v === null) {
      lines.push(`${k}:`); // an empty property from a template, left for the user to fill
      continue;
    }
    if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    if (Array.isArray(v)) {
      lines.push(`${k}:`);
      for (const x of v) lines.push(`  - ${JSON.stringify(x)}`);
    } else {
      lines.push(`${k}: ${typeof v === "number" ? v : JSON.stringify(v)}`);
    }
  }
  lines.push("---");
  return lines.join("\n");
}

/** Cover thumbnails in the note body, in px (Obsidian `![alt|width](url)` syntax). */
const COVER_WIDTH = 200;
const wiki = (basename: string) => `[[${basename}]]`;
const isUrl = (s: string) => /^https?:\/\//i.test(s);

/**
 * A note template from the vault's template folder (`<type>_template.md`).
 * Its properties are added after ours (ours win, its `tags` join my_tags); its body's {{placeholders}} are filled in.
 */
export interface Template {
  fm: Record<string, unknown>;
  body: string;
}

/** Built-in bodies, used when the vault has no template for the type — also what "기본 템플릿 만들기" writes. */
export const DEFAULT_BODIES = {
  record: "{{media}}\n\n## Memo\n\n{{memo}}\n\n{{related}}\n\n{{summary}}\n",
  diary: "{{memo}}\n\n{{related}}\n",
  quote: "{{quote}}\n\n— {{source}}\n\n{{memo}}\n\n{{related}}\n",
};

/** Replaces {{name}} with vars[name] (unknown names are left as is) and squeezes the gaps left by empty values. */
export function fillTemplate(body: string, vars: Record<string, string>): string {
  const filled = body.replace(/\{\{(\w+)\}\}/g, (m, k: string) => vars[k] ?? m);
  return `${filled.replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

/** Template properties we don't set ourselves, so they never override a record's own data. */
function extraProps(own: Record<string, unknown>, tpl?: Template): Record<string, unknown> {
  return Object.fromEntries(Object.entries(tpl?.fm ?? {}).filter(([k]) => !(k in own)));
}

/** links: frontmatter key → resolved entity note basenames. */
export function renderRecord(r: RecordData, links: Record<string, string[]>, u: UserInput, tpl?: Template): string {
  const myTags = mergeTags(tpl?.fm.tags ?? [], u.myTags);
  const own: Record<string, unknown> = {
    type: r.type,
    title: r.title,
    ...Object.fromEntries(r.entities.map((e) => [e.key, (links[e.key] ?? []).map(wiki)])),
    ...r.fields,
    url: r.url,
    cover: r.cover && !isUrl(r.cover) ? wiki(r.cover) : r.cover,
    created: u.created,
    consumed: u.consumed,
    updated: u.created,
    // `tags` is what Obsidian indexes (graph, tag pane); my_/ai_tags record where each came from.
    tags: mergeTags(myTags, u.aiTags),
    my_tags: myTags,
    ai_tags: u.aiTags ?? [],
    ai: u.ai,
    wish: u.wish,
  };
  const fm = frontmatter({ ...own, ...extraProps(own, tpl) }, ["my_tags", "ai_tags"]);
  const body = fillTemplate(tpl?.body ?? DEFAULT_BODIES[r.type === "diary" ? "diary" : "record"], {
    title: r.title,
    date: u.created,
    media: media(r),
    memo: u.memo,
    related: relatedSection(u.related),
    summary: summarySection(u.summary),
  });
  return `${fm}\n\n${body}`;
}

/** Related notes go in the body as plain links, not as a property. */
function relatedSection(related?: string[]): string {
  const names = [...new Set(related ?? [])];
  if (!names.length) return "";
  return `## Related\n\n${names.map((n) => `- ${wiki(n)}`).join("\n")}`;
}

/** The AI summary lives in its own collapsed callout, never mixed into the memo. */
export function summarySection(summary?: string[]): string {
  if (!summary?.length) return "";
  return `> [!ai]- AI 요약\n${summary.map((l) => `> - ${l}`).join("\n")}`;
}

/**
 * Songs get a playable Spotify player and YouTube Shorts memes a vertical player; others a small cover.
 * Memes show the image itself at full size.
 */
function media(r: RecordData): string {
  const spotify = r.type === "song" ? r.fields.spotify : undefined;
  if (spotify) {
    return `<iframe src="https://open.spotify.com/embed/track/${spotify}" width="100%" height="152" frameborder="0" allow="encrypted-media"></iframe>`;
  }
  const shorts = r.type === "meme" ? r.url?.match(/youtube\.com\/shorts\/([\w-]+)/)?.[1] : undefined;
  if (shorts) {
    return `<iframe src="https://www.youtube.com/embed/${shorts}" width="315" height="560" frameborder="0" allowfullscreen></iframe>`;
  }
  if (!r.cover) return "";
  if (!isUrl(r.cover)) return r.type === "meme" ? `![[${r.cover}]]` : `![[${r.cover}|${COVER_WIDTH}]]`;
  return r.type === "meme" ? `![cover](${r.cover})` : `![cover|${COVER_WIDTH}](${r.cover})`;
}

export function renderQuote(q: QuoteInput, tpl?: Template): string {
  const myTags = mergeTags(tpl?.fm.tags ?? [], q.tags);
  const own: Record<string, unknown> = {
    type: "quote",
    book: wiki(q.book),
    page: q.page,
    created: q.created,
    consumed: q.consumed,
    updated: q.created,
    tags: myTags,
    my_tags: myTags,
  };
  const fm = frontmatter({ ...own, ...extraProps(own, tpl) }, ["my_tags"]);
  const quote = q.text
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
  const body = fillTemplate(tpl?.body ?? DEFAULT_BODIES.quote, {
    date: q.created,
    quote,
    book: wiki(q.book),
    page: q.page ?? "",
    source: `${wiki(q.book)}${q.page ? `, p.${q.page}` : ""}`,
    memo: q.memo,
    related: "", // quotes have no related notes yet; keeps a template's {{related}} from showing
  });
  return `${fm}\n\n${body}`;
}

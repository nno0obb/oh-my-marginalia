import type { QuoteInput, RecordData, RecordType, UserInput } from "./types";

export const FOLDERS: Record<RecordType | "quote", string> = {
  song: "Songs",
  video: "Videos",
  book: "Books",
  meme: "Memes",
  diary: "Diary",
  link: "Links",
  quote: "Quotes",
};

export function sanitizeFileName(name: string): string {
  const s = name
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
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

export function quoteFileName(text: string): string {
  return sanitizeFileName(text.replace(/\s+/g, " ").slice(0, 40));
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

/** links: frontmatter key → resolved entity note basenames. */
export function renderRecord(r: RecordData, links: Record<string, string[]>, u: UserInput): string {
  const fm = frontmatter({
    type: r.type,
    title: r.title,
    ...Object.fromEntries(r.entities.map((e) => [e.key, (links[e.key] ?? []).map(wiki)])),
    ...r.fields,
    url: r.url,
    cover: r.cover && !isUrl(r.cover) ? wiki(r.cover) : r.cover,
    created: u.created,
    consumed: u.consumed,
    updated: u.created,
    related: [...new Set(u.related ?? [])].map(wiki),
    // `tags` is what Obsidian indexes (graph, tag pane); my_/ai_tags record where each came from.
    tags: mergeTags(u.myTags, u.aiTags),
    my_tags: u.myTags,
    ai_tags: u.aiTags ?? [],
    ai: u.ai,
    wish: u.wish,
  }, ["my_tags", "ai_tags"]);
  const body = r.type === "diary" ? u.memo : `## Memo\n\n${u.memo}`;
  return `${fm}\n\n${media(r)}${body}\n${summarySection(u.summary)}`;
}

/** The AI summary lives in its own collapsed callout, never mixed into the memo. */
export function summarySection(summary?: string[]): string {
  if (!summary?.length) return "";
  return `\n> [!ai]- AI 요약\n${summary.map((l) => `> - ${l}`).join("\n")}\n`;
}

/**
 * Songs get a playable Spotify player and YouTube Shorts memes a vertical player; others a small cover.
 * Memes show the image itself at full size.
 */
function media(r: RecordData): string {
  const spotify = r.type === "song" ? r.fields.spotify : undefined;
  if (spotify) {
    return `<iframe src="https://open.spotify.com/embed/track/${spotify}" width="100%" height="152" frameborder="0" allow="encrypted-media"></iframe>\n\n`;
  }
  const shorts = r.type === "meme" ? r.url?.match(/youtube\.com\/shorts\/([\w-]+)/)?.[1] : undefined;
  if (shorts) {
    return `<iframe src="https://www.youtube.com/embed/${shorts}" width="315" height="560" frameborder="0" allowfullscreen></iframe>\n\n`;
  }
  if (!r.cover) return "";
  if (!isUrl(r.cover)) return r.type === "meme" ? `![[${r.cover}]]\n\n` : `![[${r.cover}|${COVER_WIDTH}]]\n\n`;
  return r.type === "meme" ? `![cover](${r.cover})\n\n` : `![cover|${COVER_WIDTH}](${r.cover})\n\n`;
}

export function renderQuote(q: QuoteInput): string {
  const fm = frontmatter({
    type: "quote",
    book: wiki(q.book),
    page: q.page,
    created: q.created,
    consumed: q.consumed,
    updated: q.created,
    tags: q.tags,
    my_tags: q.tags,
  }, ["my_tags"]);
  const quote = q.text
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");
  const memo = q.memo ? `\n\n${q.memo}` : "";
  return `${fm}\n\n${quote}\n\n— ${wiki(q.book)}${q.page ? `, p.${q.page}` : ""}${memo}\n`;
}

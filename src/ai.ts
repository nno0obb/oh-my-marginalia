// AI suggestions (OpenAI): prompt, response schema and post-processing. No network here.
import { normalizeTags } from "./render";
import type { Analysis, EntityKind, RecordData, RecordType } from "./types";

export const OPENAI_MODEL = "gpt-6.2-sol";

/** What the vault contributes to a request — built only from notes without `ai: false`. */
export interface AiVaultContext {
  tags: string[];
  entities: Partial<Record<EntityKind, string[]>>;
  titles: string[];
}

export interface AiSuggestion {
  tags: string[];
  entities: { kind: EntityKind; name: string }[];
  /** New spelling → existing entity note it refers to (e.g. IU → 아이유). */
  aliases: Record<string, string>;
  song: { title: string; artist: string } | null;
  related: string[];
}

const KINDS: EntityKind[] = ["People", "Genres", "Channels", "Sites", "Platforms"];

export const SYSTEM_PROMPT = `You help archive what a person watched, listened to, read or saw into Obsidian notes.
Given one item as JSON, reply with JSON only:
- tags: 3–5 short Korean tags about mood, theme or topic. Reuse names from existing_tags exactly when they fit. No "#", no spaces (use "-"), no entity names. For a tip, one tag is the tool, technology or subject it is about (e.g. Redis, 맥북, 요리) so tips on the same subject are grouped.
- entities: people, genres, channels, sites or platforms clearly identifiable from the item (e.g. the singer in a YouTube MV title). Skip ones already in known_entities. Never include the service or website the url belongs to (e.g. Spotify, TMDB, 다음/Daum, Kakao) — that is where the metadata came from, not part of the item. Never guess.
- aliases: for any name in known_entities or entities that is the same thing as a differently spelled name in existing_entities (e.g. "IU" = "아이유"), map name → existing name.
- song: if the item is a link to a music video or live performance of one specific song, its {title, artist}; otherwise null.
- related: up to 5 names copied exactly from existing_titles that are clearly related (same creator, same series, explicitly mentioned). [] if none.`;

const str = { type: "string" };
export const AI_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tags", "entities", "aliases", "song", "related"],
  properties: {
    tags: { type: "array", items: str },
    entities: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "name"],
        properties: { kind: { type: "string", enum: KINDS }, name: str },
      },
    },
    aliases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "existing"],
        properties: { name: str, existing: str },
      },
    },
    song: {
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          required: ["title", "artist"],
          properties: { title: str, artist: str },
        },
        { type: "null" },
      ],
    },
    related: { type: "array", items: str },
  },
};

export function buildAiInput(r: RecordData, memo: string, ctx: AiVaultContext) {
  return {
    type: r.type,
    title: r.title,
    url: r.url,
    fields: r.fields,
    known_entities: r.entities.flatMap((e) => e.names.map((name) => ({ kind: e.kind, name }))),
    memo,
    existing_tags: ctx.tags,
    existing_entities: ctx.entities,
    existing_titles: ctx.titles,
  };
}

interface RawSuggestion {
  tags?: unknown;
  entities?: unknown;
  aliases?: unknown;
  song?: unknown;
  related?: unknown;
}
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Validates the model output against what actually exists, so nothing invented reaches the note. */
export function normalizeSuggestion(raw: RawSuggestion, r: RecordData, ctx: AiVaultContext): AiSuggestion {
  const known = new Set(r.entities.flatMap((e) => e.names.map((n) => n.toLowerCase())));
  const existingEntities = new Set(Object.values(ctx.entities).flat());
  const titles = new Set(ctx.titles);
  // The service the metadata came from (open.spotify.com → "Spotify") is not an entity of the item.
  const host = (URL.canParse(r.url ?? "") ? new URL(r.url!).hostname : "").toLowerCase();
  const isSource = (name: string) => !!host && host.includes(name.toLowerCase().replace(/\s+/g, ""));

  const entities: AiSuggestion["entities"] = [];
  for (const e of arr(raw.entities) as { kind?: unknown; name?: unknown }[]) {
    const name = text(e?.name);
    const kind = KINDS.find((k) => k === e?.kind);
    if (!name || !kind || known.has(name.toLowerCase()) || isSource(name)) continue;
    known.add(name.toLowerCase());
    entities.push({ kind, name });
  }

  const aliases: Record<string, string> = {};
  for (const a of arr(raw.aliases) as { name?: unknown; existing?: unknown }[]) {
    const name = text(a?.name);
    const existing = text(a?.existing);
    if (name && existing && name !== existing && existingEntities.has(existing)) aliases[name] = existing;
  }

  const song = raw.song as { title?: unknown; artist?: unknown } | null | undefined;
  return {
    tags: normalizeTags(arr(raw.tags).map(text).join(",")),
    entities,
    aliases,
    song: r.type === "link" && text(song?.title) && text(song?.artist) ? { title: text(song?.title), artist: text(song?.artist) } : null,
    related: [...new Set(arr(raw.related).map(text))].filter((t) => titles.has(t)).slice(0, 5),
  };
}

/** Frontmatter key for an AI-found entity, following the keys each record type already uses. */
export function entityKey(type: RecordType, kind: EntityKind): string {
  if (kind === "People") {
    return ({ song: "artists", book: "authors", video: "cast" } as Partial<Record<RecordType, string>>)[type] ?? "people";
  }
  return { Genres: "genres", Channels: "channel", Sites: "site", Platforms: "platforms" }[kind];
}

/** Adds accepted AI entities into the record's own entity lists (no separate "AI" properties). */
export function mergeEntities(r: RecordData, extra: { kind: EntityKind; name: string }[]): RecordData {
  const entities = r.entities.map((e) => ({ ...e, names: [...e.names] }));
  for (const { kind, name } of extra) {
    const key = entityKey(r.type, kind);
    const group = entities.find((e) => e.key === key);
    if (group) group.names.push(name);
    else entities.push({ key, kind, names: [name] });
  }
  return { ...r, entities };
}

// ---- Kind of a typed text (OpenAI): what the user is about to record ----

export const TEXT_KINDS = ["song", "video", "book", "game", "tip"] as const;
export type TextKind = (typeof TEXT_KINDS)[number];

export const CLASSIFY_PROMPT = `The user typed this to record something they listened to, watched or read, or a tip to remember. Reply with JSON only:
- kind: "song", "video" (movie, drama, series, documentary, animation, variety show) "book" (also comics, manga, webtoons, light novels) or "game" (video, PC, console or mobile game) when it names one (a title, maybe with the artist or author); "tip" when it is a how-to, a task to remember how to do, a life hack or a piece of advice (e.g. "Redis 비밀번호 변경", "맥북 배터리 오래 쓰는 법", "김치찌개는 신김치로").
- query: for song/video/book/game, the search keywords — the title (and artist/author if given) without words like 노래, 영화, 드라마, 다큐, 책, 게임. For tip, a short title for it.`;

export const CLASSIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "query"],
  properties: { kind: { type: "string", enum: [...TEXT_KINDS] }, query: str },
};

/** Only the start of the text is sent — a title is short. */
export const classifyInput = (text: string) => text.slice(0, 200);

export function parseKind(raw: { kind?: unknown; query?: unknown }, typed: string): { kind: TextKind; query: string } | null {
  const kind = TEXT_KINDS.find((k) => k === raw.kind);
  if (!kind) return null;
  return { kind, query: text(raw.query) || typed.trim() };
}

// ---- YouTube (Gemini): it watches the video for the AI tags and the "AI 요약" ----

export const GEMINI_MODEL = "gemini-4-hydrogen";

export const ANALYSIS_PROMPT = `The user saved this YouTube video. Watch it and reply in Korean, as JSON:
- tags: 3–5 short Korean tags about its topic, theme or mood. Reuse names from existing_tags exactly when they fit. No "#", no spaces (use "-"), no person or channel names.
- summary: 3–5 short sentences, one per key point, summarizing what it explains and the insights worth remembering. Be concrete: name the examples, analogies or arguments it uses. No bullet markers.
Use only what is in the video. If you cannot watch it, reply with tags [] and summary [].`;

export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: { tags: { type: "array", items: str }, summary: { type: "array", items: str } },
  required: ["tags", "summary"],
};

export const isYoutube = (url: string) =>
  URL.canParse(url) && /(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(url).hostname);

/** Gemini Interactions request with the YouTube URL passed as a video (Gemini watches it). */
export function buildAnalysisRequest(r: RecordData & { url: string }, existingTags: string[]) {
  return {
    model: GEMINI_MODEL,
    system_instruction: ANALYSIS_PROMPT,
    input: [
      { type: "text", text: JSON.stringify({ title: r.title, existing_tags: existingTags }) },
      { type: "video", uri: r.url },
    ],
    response_format: { type: "text", mime_type: "application/json", schema: ANALYSIS_SCHEMA },
    store: false,
  };
}

interface Interaction {
  status?: string;
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
  errors?: { message?: string }[];
}

/** Reads the model output out of an Interaction; null when the model could not watch the video. */
export function parseAnalysis(res: Interaction): Analysis | null {
  if (res.status !== "completed") {
    throw new Error(res.errors?.[0]?.message ?? `Gemini: ${res.status ?? "no status"}`);
  }
  const out = (res.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("");
  let raw: { tags?: unknown; summary?: unknown };
  try {
    raw = JSON.parse(out) as typeof raw;
  } catch {
    return null;
  }
  const tags = normalizeTags(arr(raw.tags).map(text).join(","));
  const summary = cleanSummary(raw.summary);
  return tags.length || summary.length ? { tags, summary } : null;
}

/** Up to 5 non-empty lines, without bullet markers the model added anyway. */
export const cleanSummary = (v: unknown): string[] =>
  arr(v)
    .map((l) => text(l).replace(/^[-*•]\s*/, ""))
    .filter(Boolean)
    .slice(0, 5);

// ---- 팁 "AI 요약" (OpenAI): the tip organized into its key steps or points ----

export const TIP_SUMMARY_PROMPT = `The user saved a tip (title, memo — often notes or a conversation they pasted — maybe a url). Reply in Korean, as JSON:
- summary: 3–5 lines with the key points of the memo, in order: the steps, commands, settings or caveats it gives, kept exact. Use only what is in the memo; add nothing of your own. No bullet markers.
If the memo has nothing beyond the title, reply with summary [].`;

export const TIP_SUMMARY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary"],
  properties: { summary: { type: "array", items: str } },
};

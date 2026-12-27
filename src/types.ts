/**
 * Every archived item is one "record" note with the same shape; `type` is its category.
 * Records are connected through entity notes (people, genres, ...) and personal tags.
 */
export type RecordType = "song" | "video" | "book" | "meme" | "tip" | "diary" | "link" | "game";
/** TMDB's media types; a `video` record keeps which one it is as `format` (movie / series). */
export type ScreenType = "movie" | "tv";
export type EntityKind = "People" | "Channels" | "Genres" | "Sites" | "Platforms";

/** A group of entities stored under one frontmatter key, e.g. artists → People. */
export interface EntityRef {
  key: string;
  kind: EntityKind;
  names: string[];
}

export interface RecordData {
  type: RecordType;
  title: string;
  url?: string;
  /** Remote image URL, or a vault path for images saved locally (memes). */
  cover?: string;
  fields: Record<string, string | number | undefined>;
  entities: EntityRef[];
  /** Provider IDs needed to fetch details after the user picks a result. Not written to the note. */
  refs?: Record<string, string>;
}

/** API keys read from Obsidian's secret storage; null when not configured. */
export interface ApiKeys {
  /** TMDB "API 읽기 액세스 토큰" (preferred) */
  tmdb: string | null;
  /** TMDB "API 키" (used when no access token is set) */
  tmdbApiKey: string | null;
  openaiKey: string | null;
  /** Google Gemini — used only for YouTube videos: it watches them for the AI tags and "AI 요약". */
  geminiKey: string | null;
  kakao: string | null;
  spotifyId: string | null;
  spotifySecret: string | null;
  /** IGDB (Twitch app) — games */
  igdbId: string | null;
  igdbSecret: string | null;
}

export interface UserInput {
  /** Tags typed by the user. */
  myTags: string[];
  /** Tags suggested by AI and kept by the user. */
  aiTags?: string[];
  /** The user's own words (feelings, notes). */
  memo: string;
  /** Registration date (YYYY-MM-DD). `updated` starts equal to it and follows later edits. */
  created: string;
  /** When it was actually read/watched/listened to; empty for wishlist items. */
  consumed?: string;
  /** Basenames of other notes, linked in the body's Related section. */
  related?: string[];
  /** false = never send this note to AI, and leave it out of AI context. */
  ai: boolean;
  /** "AI 요약" bullet points, written as a collapsed callout apart from the memo. */
  summary?: string[];
  /** Wishlist: saved to read/watch later. Undefined for kinds without a wishlist (meme, diary). */
  wish?: boolean;
}

/** What Gemini got from watching a YouTube video. */
export interface Analysis {
  tags: string[];
  /** 3–5 key points, one sentence each. */
  summary: string[];
}

export interface QuoteInput {
  text: string;
  book: string; // basename of the book note
  page?: string;
  tags: string[];
  memo: string;
  created: string;
  consumed: string;
}

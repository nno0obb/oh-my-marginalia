// Pure mapping from external API responses to RecordData (no network here).
import type { RecordData, ScreenType } from "./types";

// Response shapes — only the fields we read. All optional: external APIs may omit any of them.
export interface YoutubeOembed {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}
export interface SpotifyTrack {
  id: string;
  name?: string;
  artists?: { id: string; name: string }[];
  album?: { name?: string; release_date?: string; images?: { url: string }[] };
  external_urls?: { spotify?: string };
}
export interface KakaoBook {
  title?: string;
  authors?: string[];
  translators?: string[];
  publisher?: string;
  datetime?: string;
  isbn?: string;
  thumbnail?: string;
  url?: string;
}

const nonEmpty = (...names: (string | undefined)[]) => names.filter((n): n is string => !!n);

// ---- Links: YouTube, news, blogs, ... ----
// Every URL that isn't a song/movie/book/meme is a "link". Where it came from is the `site` entity
// (YouTube, 한겨레, ...) — plus `channel` for YouTube — and `format` says whether it's a video or article.

// YouTube (oEmbed)
export const youtubeOembedUrl = (url: string) =>
  `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;

export function mapYoutube(url: string, j: YoutubeOembed): RecordData {
  return {
    type: "link",
    title: j.title || url,
    url,
    cover: j.thumbnail_url,
    fields: { format: "video" },
    entities: [
      { key: "site", kind: "Sites", names: ["YouTube"] },
      { key: "channel", kind: "Channels", names: nonEmpty(j.author_name) },
    ],
  };
}

/** Short vertical videos (YouTube Shorts, Instagram Reels, TikTok) are memes, not links. */
export function isShortVideo(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const u = new URL(url);
  const host = u.hostname.replace(/^(www|m)\./, "");
  return (
    (host === "youtube.com" && u.pathname.startsWith("/shorts/")) ||
    (host === "instagram.com" && /^\/(reels?|p)\//.test(u.pathname)) ||
    (host === "tiktok.com" && u.pathname.includes("/video/"))
  );
}

// Any web page (OpenGraph / <title>)
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function parseMeta(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3];
    }
    const key = (attrs.property ?? attrs.name)?.toLowerCase();
    if (key && attrs.content && !(key in out)) out[key] = decodeEntities(attrs.content.trim());
  }
  const t = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  if (t) out["html:title"] = decodeEntities(t[1].trim());
  return out;
}

export function mapWeb(url: string, html: string): RecordData {
  const m = parseMeta(html);
  const host = new URL(url).hostname.replace(/^www\./, "");
  let cover: string | undefined = m["og:image"];
  if (cover) {
    try {
      cover = new URL(cover, url).href;
    } catch {
      cover = undefined;
    }
  }
  const ogType = m["og:type"] ?? "";
  const format = ogType.startsWith("video") ? "video" : ogType === "article" ? "article" : undefined;
  return {
    type: "link",
    title: m["og:title"] || m["twitter:title"] || m["html:title"] || host,
    url,
    cover,
    fields: { format, description: m["og:description"] || m["description"] },
    entities: [{ key: "site", kind: "Sites", names: [m["og:site_name"] || host] }],
  };
}

// ---- Songs (Spotify Web API, client credentials) ----
export const spotifySearchUrl = (q: string) =>
  `https://api.spotify.com/v1/search?type=track&market=KR&limit=10&q=${encodeURIComponent(q)}`;
export const spotifyArtistUrl = (id: string) => `https://api.spotify.com/v1/artists/${id}`;

export function mapSpotifyTrack(t: SpotifyTrack): RecordData {
  const artists = t.artists ?? [];
  return {
    type: "song",
    title: t.name || "Untitled",
    url: t.external_urls?.spotify,
    cover: t.album?.images?.[0]?.url, // largest first
    fields: { album: t.album?.name, released: t.album?.release_date, spotify: t.id },
    entities: [{ key: "artists", kind: "People", names: nonEmpty(...artists.map((a) => a.name)) }],
    refs: artists[0] ? { spotifyArtist: artists[0].id } : undefined,
  };
}

/** Spotify keeps genres on the artist, not the track. */
export function withSpotifyGenres(r: RecordData, genres: string[] = []): RecordData {
  return { ...r, entities: [...r.entities, { key: "genres", kind: "Genres", names: genres.slice(0, 3) }] };
}

// ---- Books (Kakao/Daum book search, REST API key) ----
export const kakaoBookUrl = (q: string) =>
  `https://dapi.kakao.com/v3/search/book?size=10&query=${encodeURIComponent(q)}`;

export function mapKakaoBook(b: KakaoBook): RecordData {
  return {
    type: "book",
    title: b.title || "Untitled",
    url: b.url,
    cover: b.thumbnail || undefined,
    fields: {
      publisher: b.publisher,
      published: b.datetime?.slice(0, 10) || undefined,
      // "<ISBN-10> <ISBN-13>"; either may be missing
      isbn: b.isbn?.split(" ").find((n) => n.length === 13) || b.isbn?.trim() || undefined,
    },
    entities: [
      { key: "authors", kind: "People", names: b.authors ?? [] },
      { key: "translators", kind: "People", names: b.translators ?? [] },
    ],
  };
}

// ---- Movies & TV (TMDB, free "API read access token") ----
export interface TmdbSearchItem {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
}
export interface TmdbDetail {
  genres?: { name: string }[];
  created_by?: { name: string }[];
  credits?: { cast?: { name: string }[]; crew?: { name: string; job?: string }[] };
}

/** Searches movies and series together. */
export const tmdbSearchUrl = (q: string) =>
  `https://api.themoviedb.org/3/search/multi?language=ko-KR&include_adult=false&query=${encodeURIComponent(q)}`;
export const tmdbDetailUrl = (type: ScreenType, id: string | number) =>
  `https://api.themoviedb.org/3/${type}/${id}?language=ko-KR&append_to_response=credits`;

/** Movies and series are both `video` records; `format` keeps which (movie / series). */
export function mapTmdbSearch(it: TmdbSearchItem): RecordData | undefined {
  const t = it.media_type;
  if (t !== "movie" && t !== "tv") return undefined;
  const title = it.title || it.name || "Untitled";
  const original = it.original_title || it.original_name;
  return {
    type: "video",
    title,
    url: `https://www.themoviedb.org/${t}/${it.id}`,
    cover: it.poster_path ? `https://image.tmdb.org/t/p/w500${it.poster_path}` : undefined,
    fields: {
      format: t === "tv" ? "series" : "movie",
      original: original !== title ? original : undefined,
      released: it.release_date || it.first_air_date || undefined,
      tmdb: it.id,
    },
    entities: [],
  };
}

/** TMDB media type of a `video` record. */
export const screenType = (r: RecordData): ScreenType => (r.fields.format === "series" ? "tv" : "movie");

export function withTmdbDetail(r: RecordData, d: TmdbDetail): RecordData {
  const tv = screenType(r) === "tv";
  const makers = tv
    ? (d.created_by ?? []).map((p) => p.name)
    : (d.credits?.crew ?? []).filter((c) => c.job === "Director").map((c) => c.name);
  return {
    ...r,
    entities: [
      { key: tv ? "creators" : "directors", kind: "People", names: makers },
      { key: "cast", kind: "People", names: (d.credits?.cast ?? []).slice(0, 3).map((c) => c.name) },
      { key: "genres", kind: "Genres", names: (d.genres ?? []).map((g) => g.name) },
      ...r.entities,
    ],
  };
}

// ---- Games (IGDB, Twitch app client credentials) ----
export interface IgdbGame {
  id: number;
  name?: string;
  url?: string;
  first_release_date?: number; // unix seconds
  cover?: { image_id?: string };
  genres?: { name?: string }[];
  platforms?: { name?: string }[];
  involved_companies?: { developer?: boolean; company?: { name?: string } }[];
  game_localizations?: { name?: string; region?: { identifier?: string } }[];
  alternative_names?: { name?: string; comment?: string }[];
}

const IGDB_FIELDS = [
  "name",
  "url",
  "first_release_date",
  "cover.image_id",
  "genres.name",
  "platforms.name",
  "involved_companies.developer",
  "involved_companies.company.name",
  "game_localizations.name",
  "game_localizations.region.identifier",
  "alternative_names.name",
  "alternative_names.comment",
].join(",");

/** Apicalypse body for POST /v4/games: main games only (no editions/ports of another entry). */
export function igdbSearchBody(q: string): string {
  const term = q.replace(/["\\]/g, " ").trim();
  return `search "${term}"; fields ${IGDB_FIELDS}; where version_parent = null; limit 10;`;
}

const hasHangul = (s?: string) => !!s && /[가-힣]/.test(s);

/** The Korean title IGDB knows, from the Korean localization or a Korean alternative name. */
function koreanName(g: IgdbGame): string | undefined {
  const loc = g.game_localizations?.find((l) => l.region?.identifier === "korea" && hasHangul(l.name))?.name;
  return loc ?? g.alternative_names?.find((a) => /korean/i.test(a.comment ?? "") && hasHangul(a.name))?.name;
}

/** The Korean title (when IGDB has one) is the title and the original name is kept, like movies. */
export function mapIgdbGame(g: IgdbGame): RecordData {
  const name = g.name || "Untitled";
  const ko = koreanName(g);
  const developers = (g.involved_companies ?? []).filter((c) => c.developer).map((c) => c.company?.name);
  return {
    type: "game",
    title: ko ?? name,
    url: g.url,
    cover: g.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg` : undefined,
    fields: {
      original: ko ? name : undefined,
      developer: nonEmpty(...developers).join(", ") || undefined,
      released: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : undefined,
      igdb: g.id,
    },
    entities: [
      { key: "genres", kind: "Genres", names: nonEmpty(...(g.genres ?? []).map((x) => x.name)) },
      { key: "platforms", kind: "Platforms", names: nonEmpty(...(g.platforms ?? []).map((x) => x.name)) },
    ],
  };
}

// ---- Netflix (title page OpenGraph) ----
/** "오징어 게임, 지금 시청하세요 | 넷플릭스 공식 사이트" → "오징어 게임" */
export function cleanNetflixTitle(t: string): string {
  return t
    .replace(/\s*\|\s*(넷플릭스|Netflix).*$/i, "")
    .replace(/,?\s*지금 시청하세요$/, "")
    .replace(/^Watch\s+/i, "")
    .trim();
}

/** The page doesn't say movie or series; a TMDB match fills that in later. */
export function mapNetflix(url: string, html: string): RecordData {
  const w = mapWeb(url, html);
  return {
    type: "video",
    title: cleanNetflixTitle(w.title),
    url,
    cover: w.cover,
    fields: { description: w.fields.description },
    entities: [{ key: "platforms", kind: "Platforms", names: ["Netflix"] }],
  };
}

import { requestUrl } from "obsidian";
import {
  AI_SCHEMA,
  CLASSIFY_PROMPT,
  CLASSIFY_SCHEMA,
  OPENAI_MODEL,
  SYSTEM_PROMPT,
  TIP_SUMMARY_PROMPT,
  TIP_SUMMARY_SCHEMA,
  classifyInput,
  cleanSummary,
  buildAnalysisRequest,
  parseAnalysis,
} from "./ai";
import { type Input, imageExt } from "./detect";
import {
  type IgdbGame,
  type KakaoBook,
  type SpotifyTrack,
  type TmdbDetail,
  type TmdbSearchItem,
  type YoutubeOembed,
  igdbSearchBody,
  kakaoBookUrl,
  mapIgdbGame,
  mapKakaoBook,
  mapNetflix,
  mapSpotifyTrack,
  mapTmdbSearch,
  mapWeb,
  mapYoutube,
  spotifyArtistUrl,
  spotifySearchUrl,
  tmdbDetailUrl,
  tmdbSearchUrl,
  withSpotifyGenres,
  isShortVideo,
  screenType,
  withTmdbDetail,
  youtubeOembedUrl,
} from "./sources";
import type { Analysis, ApiKeys, RecordData } from "./types";

/** A URL's record; short vertical videos (Shorts, Reels) become memes. */
export async function fetchRecord(input: Extract<Input, { kind: "youtube" | "netflix" | "web" }>, keys: ApiKeys): Promise<RecordData> {
  const r = await fetchUrl(input, keys);
  return r.type === "link" && isShortVideo(input.url) ? { ...r, type: "meme" } : r;
}

async function fetchUrl(input: Extract<Input, { kind: "youtube" | "netflix" | "web" }>, keys: ApiKeys): Promise<RecordData> {
  if (input.kind === "youtube") {
    try {
      return mapYoutube(input.url, (await requestUrl(youtubeOembedUrl(input.url))).json as YoutubeOembed);
    } catch {
      // Not a video URL (e.g. a channel page) — fall back to plain web metadata.
    }
  }
  const html = (await requestUrl(input.url)).text;
  if (input.kind !== "netflix") return mapWeb(input.url, html);

  // Netflix pages only give a title and poster; with a TMDB token, fill in director/cast/genres.
  const base = mapNetflix(input.url, html);
  if (!hasTmdb(keys)) return base;
  const hit = (await searchScreen(base.title, keys))[0];
  if (!hit) return base;
  const full = await enrich(hit, keys);
  return { ...full, url: input.url, entities: [...full.entities, ...base.entities] };
}

// ---- Spotify: app-only token (client credentials), cached until it expires ----
let spotifyToken: { value: string; expires: number; clientId: string } | undefined;

async function spotify<T>(url: string, keys: ApiKeys): Promise<T> {
  const { spotifyId: id, spotifySecret: secret } = keys;
  if (!id || !secret) throw new Error("설정에서 Spotify Client ID와 Secret을 넣어 주세요.");
  if (!spotifyToken || spotifyToken.clientId !== id || Date.now() > spotifyToken.expires) {
    const res = await requestUrl({
      url: "https://accounts.spotify.com/api/token",
      method: "POST",
      headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}` },
      contentType: "application/x-www-form-urlencoded",
      body: "grant_type=client_credentials",
    });
    const j = res.json as { access_token: string; expires_in: number };
    spotifyToken = { value: j.access_token, expires: Date.now() + (j.expires_in - 60) * 1000, clientId: id };
  }
  // Accept-Language asks for Korean names where Spotify has them (e.g. 아이유 instead of IU).
  const headers = { Authorization: `Bearer ${spotifyToken.value}`, "Accept-Language": "ko-KR" };
  return (await requestUrl({ url, headers })).json as T;
}

export async function searchSongs(q: string, keys: ApiKeys): Promise<RecordData[]> {
  const j = await spotify<{ tracks?: { items?: SpotifyTrack[] } }>(spotifySearchUrl(q), keys);
  return (j.tracks?.items ?? []).map(mapSpotifyTrack);
}

export async function searchBooks(q: string, keys: ApiKeys): Promise<RecordData[]> {
  if (!keys.kakao) throw new Error("설정에서 카카오 REST API 키를 넣어 주세요.");
  const res = await requestUrl({ url: kakaoBookUrl(q), headers: { Authorization: `KakaoAK ${keys.kakao}` } });
  return ((res.json as { documents?: KakaoBook[] }).documents ?? []).map(mapKakaoBook);
}

// ---- IGDB: Twitch app-only token (client credentials), cached until it expires ----
let igdbToken: { value: string; expires: number; clientId: string } | undefined;

export async function searchGames(q: string, keys: ApiKeys): Promise<RecordData[]> {
  const { igdbId: id, igdbSecret: secret } = keys;
  if (!id || !secret) throw new Error("설정에서 IGDB Client ID와 Client Secret을 넣어 주세요.");
  if (!igdbToken || igdbToken.clientId !== id || Date.now() > igdbToken.expires) {
    const res = await requestUrl({
      url: "https://id.twitch.tv/oauth2/token",
      method: "POST",
      contentType: "application/x-www-form-urlencoded",
      body: `client_id=${encodeURIComponent(id)}&client_secret=${encodeURIComponent(secret)}&grant_type=client_credentials`,
      throw: false,
    });
    if (res.status >= 400) throw new Error(`IGDB 토큰 발급 실패 (${res.status}): Client ID와 Client Secret을 확인해 주세요.`);
    const j = res.json as { access_token: string; expires_in: number };
    igdbToken = { value: j.access_token, expires: Date.now() + (j.expires_in - 60) * 1000, clientId: id };
  }
  const res = await requestUrl({
    url: "https://api.igdb.com/v4/games",
    method: "POST",
    headers: { "Client-ID": id, Authorization: `Bearer ${igdbToken.value}` },
    contentType: "text/plain",
    body: igdbSearchBody(q),
  });
  return ((res.json as IgdbGame[]) ?? []).map(mapIgdbGame);
}

export const hasTmdb = (keys: ApiKeys) => !!(keys.tmdb || keys.tmdbApiKey);

/** Uses the access token (Bearer header) if set, otherwise the API key (query param). */
async function tmdb<T>(url: string, keys: ApiKeys): Promise<T> {
  if (keys.tmdb) return (await requestUrl({ url, headers: { Authorization: `Bearer ${keys.tmdb}` } })).json as T;
  if (keys.tmdbApiKey) return (await requestUrl(`${url}&api_key=${encodeURIComponent(keys.tmdbApiKey)}`)).json as T;
  throw new Error("설정에서 TMDB 토큰이나 API 키를 넣어 주세요.");
}

/** Movies and series on TMDB, together. */
export async function searchScreen(q: string, keys: ApiKeys): Promise<RecordData[]> {
  const j = await tmdb<{ results?: TmdbSearchItem[] }>(tmdbSearchUrl(q), keys);
  return (j.results ?? []).map(mapTmdbSearch).filter((r): r is RecordData => !!r);
}

/** Adds detail-only metadata to a picked search result: TMDB credits/genres, Spotify artist genres. */
export async function enrich(r: RecordData, keys: ApiKeys): Promise<RecordData> {
  if (r.type === "video" && hasTmdb(keys) && r.fields.tmdb !== undefined) {
    return withTmdbDetail(r, await tmdb<TmdbDetail>(tmdbDetailUrl(screenType(r), r.fields.tmdb), keys));
  }
  if (r.type === "song" && r.refs?.spotifyArtist) {
    const artist = await spotify<{ genres?: string[] }>(spotifyArtistUrl(r.refs.spotifyArtist), keys);
    return withSpotifyGenres(r, artist.genres);
  }
  return r;
}

export async function fetchImage(url: string): Promise<{ data: ArrayBuffer; ext: string }> {
  const res = await requestUrl(url);
  return { data: res.arrayBuffer, ext: imageExt(url, res.headers["content-type"]) };
}

/** One OpenAI call per record; returns the raw JSON object for `normalizeSuggestion`. */
export const aiSuggest = (key: string, input: object) => openai(key, SYSTEM_PROMPT, AI_SCHEMA, JSON.stringify(input));

/** What kind of record a typed text is; returns the raw JSON object for `parseKind`. */
export const aiClassify = (key: string, text: string) => openai(key, CLASSIFY_PROMPT, CLASSIFY_SCHEMA, classifyInput(text));

/** A tip's key steps or points for its "AI 요약". */
export async function aiTipSummary(key: string, r: RecordData, memo: string): Promise<string[]> {
  const raw = await openai(key, TIP_SUMMARY_PROMPT, TIP_SUMMARY_SCHEMA, JSON.stringify({ title: r.title, memo, url: r.url }));
  return cleanSummary((raw as { summary?: unknown }).summary);
}

async function openai(key: string, system: string, schema: object, user: string): Promise<object> {
  const res = await requestUrl({
    url: "https://api.openai.com/v1/chat/completions",
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    contentType: "application/json",
    body: JSON.stringify({
      model: OPENAI_MODEL,
      reasoning_effort: "low",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { name: "marginalia", strict: true, schema } },
    }),
    throw: false,
  });
  if (res.status >= 400) {
    // Surface OpenAI's own reason (e.g. model_not_found) instead of a bare status code.
    const err = (res.json as { error?: { message?: string } } | undefined)?.error?.message;
    throw new Error(`OpenAI ${res.status}${err ? `: ${err}` : ""}`);
  }
  const content = (res.json as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content;
  return JSON.parse(content ?? "{}") as object;
}

/** Gemini watches a YouTube video for tags and a summary; can take a minute. null = it could not watch it. */
export async function analyze(key: string, r: RecordData & { url: string }, existingTags: string[]): Promise<Analysis | null> {
  const res = await requestUrl({
    url: "https://generativelanguage.googleapis.com/v1beta/interactions",
    method: "POST",
    headers: { "x-goog-api-key": key },
    contentType: "application/json",
    body: JSON.stringify(buildAnalysisRequest(r, existingTags)),
    throw: false,
  });
  if (res.status >= 400) {
    const err = (res.json as { error?: { message?: string } } | undefined)?.error?.message;
    throw new Error(`Gemini ${res.status}${err ? `: ${err}` : ""}`);
  }
  return parseAnalysis(res.json as Parameters<typeof parseAnalysis>[0]);
}

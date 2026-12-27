import { describe, expect, it } from "vitest";
import { buildAnalysisRequest, classifyInput, entityKey, parseKind, isYoutube, mergeEntities, normalizeSuggestion, parseAnalysis } from "../src/ai";
import { detect, imageExt } from "../src/detect";
import { mergeTags, nextQuoteNumber, normalizeTags, quoteFileName, recordFileName, renderQuote, renderRecord, sanitizeFileName } from "../src/render";
import {
  cleanNetflixTitle,
  igdbSearchBody,
  mapIgdbGame,
  mapKakaoBook,
  mapNetflix,
  mapSpotifyTrack,
  mapTmdbSearch,
  mapWeb,
  mapYoutube,
  isShortVideo,
  withSpotifyGenres,
  withTmdbDetail,
} from "../src/sources";

describe("detect", () => {
  it.each([
    ["https://www.youtube.com/watch?v=abc", "youtube"],
    ["https://youtu.be/abc", "youtube"],
    ["https://music.youtube.com/watch?v=abc", "youtube"],
    ["https://example.com/post", "web"],
    ["https://www.netflix.com/kr/title/81040344", "netflix"],
    ["https://i.imgur.com/abc.JPG?x=1", "image"],
    ["  밤편지  ", "query"],
    ["http://", "query"],
  ])("%s → %s", (raw, kind) => {
    expect(detect(raw).kind).toBe(kind);
  });

  it("trims query text", () => {
    expect(detect("  밤편지 ")).toEqual({ kind: "query", text: "밤편지" });
  });
});

describe("render helpers", () => {
  it("sanitizes file names", () => {
    expect(sanitizeFileName('a/b: c*"[x]#')).toBe("a b c x");
    expect(sanitizeFileName("부동산 계약 이렇게 쉬웠어?")).toBe("부동산 계약 이렇게 쉬웠어？");
    expect(sanitizeFileName("...")).toBe("Untitled");
  });

  it("merges my_tags and ai_tags from raw frontmatter", () => {
    expect(mergeTags(["위로", "#새벽감성"], ["위로", "응원"])).toEqual(["위로", "새벽감성", "응원"]);
    expect(mergeTags("하나", null)).toEqual(["하나"]);
    expect(mergeTags(undefined, [1, "둘"])).toEqual(["둘"]);
  });

  it("normalizes tags", () => {
    expect(normalizeTags("새벽감성, #위로, 비 오는 날, 위로,")).toEqual(["새벽감성", "위로", "비-오는-날"]);
  });

  it("adds artist to song file names only", () => {
    const song = mapSpotifyTrack({ id: "t", name: "밤편지", artists: [{ id: "a", name: "아이유" }] });
    expect(recordFileName(song)).toBe("밤편지 - 아이유");
    expect(recordFileName(mapKakaoBook({ title: "소년이 온다" }))).toBe("소년이 온다");
  });

  it("numbers quote file names per book", () => {
    expect(quoteFileName("모순", 7)).toBe("모순 - @007");
    expect(quoteFileName("모순", 1234)).toBe("모순 - @1234");
    expect(nextQuoteNumber("모순", [])).toBe(1);
    expect(nextQuoteNumber("모순", ["모순 - @001", "모순 - @012", "모순 - @003 (2)", "환상통 - @099", "모순"])).toBe(13);
  });
});

describe("renderRecord", () => {
  it("writes entity links, fields and personal tags to frontmatter", () => {
    const r = withSpotifyGenres(
      mapSpotifyTrack({
        id: "t1",
        name: "밤편지",
        artists: [{ id: "a1", name: "아이유" }],
        album: { name: "Palette", release_date: "2017-03-24", images: [{ url: "https://x/640.jpg" }, { url: "https://x/300.jpg" }] },
        external_urls: { spotify: "https://open.spotify.com/track/t1" },
      }),
      ["k-pop"],
    );
    const md = renderRecord(r, { artists: ["아이유"], genres: ["k-pop"] }, {
      myTags: ["새벽감성"],
      aiTags: ["위로", "새벽감성"],
      memo: "좋다",
      created: "2026-12-12",
      consumed: "2026-12-10",
      ai: true,
      wish: false,
    });
    expect(md).toBe(
      [
        "---",
        "type: \"song\"",
        "title: \"밤편지\"",
        "artists:",
        "  - \"[[아이유]]\"",
        "genres:",
        "  - \"[[k-pop]]\"",
        "album: \"Palette\"",
        "released: \"2017-03-24\"",
        "spotify: \"t1\"",
        "url: \"https://open.spotify.com/track/t1\"",
        "cover: \"https://x/640.jpg\"",
        "created: \"2026-12-12\"",
        "consumed: \"2026-12-10\"",
        "updated: \"2026-12-12\"",
        "tags:",
        "  - \"새벽감성\"",
        "  - \"위로\"",
        "my_tags:",
        "  - \"새벽감성\"",
        "ai_tags:",
        "  - \"위로\"",
        "  - \"새벽감성\"",
        "ai: true",
        "wish: false",
        "---",
        "",
        '<iframe src="https://open.spotify.com/embed/track/t1" width="100%" height="152" frameborder="0" allow="encrypted-media"></iframe>',
        "",
        "## Memo",
        "",
        "좋다",
        "",
      ].join("\n"),
    );
  });

  it("omits empty values", () => {
    const md = renderRecord(mapKakaoBook({ title: "책", thumbnail: "" }), {}, {
      myTags: [],
      memo: "",
      created: "2026-12-13",
      ai: false,
      wish: true,
    });
    expect(md).not.toMatch(/authors|cover|consumed|^tags/m);
    expect(md).toContain("my_tags: []\nai_tags: []");
    expect(md).toContain("wish: true");
    expect(md).toContain("ai: false");
  });
});

describe("renderQuote", () => {
  it("links the quote to its book", () => {
    const md = renderQuote({
      text: "첫 줄\n둘째 줄",
      book: "소년이 온다",
      page: "42",
      tags: ["슬픔"],
      memo: "",
      created: "2026-12-13",
      consumed: "2026-12-13",
    });
    expect(md).toContain('book: "[[소년이 온다]]"');
    expect(md).toContain("> 첫 줄\n> 둘째 줄");
    expect(md).toContain("— [[소년이 온다]], p.42");
    expect(md).not.toContain("{{related}}");
  });
});

describe("sources", () => {
  it("maps YouTube oEmbed", () => {
    const r = mapYoutube("https://youtu.be/a", { title: "T", author_name: "Ch", thumbnail_url: "https://i" });
    expect(r).toMatchObject({ type: "link", title: "T", cover: "https://i", fields: { format: "video" } });
    expect(r.entities).toEqual([
      { key: "site", kind: "Sites", names: ["YouTube"] },
      { key: "channel", kind: "Channels", names: ["Ch"] },
    ]);
  });

  it("parses OpenGraph with fallbacks", () => {
    const html = `<html><head><title>Fallback</title>
      <meta property="og:title" content="Tom &amp; Jerry">
      <meta content='/img.png' property='og:image'>
      <meta name="description" content="desc"></head></html>`;
    const r = mapWeb("https://www.example.com/a/b", html);
    expect(r.title).toBe("Tom & Jerry");
    expect(r.cover).toBe("https://www.example.com/img.png");
    expect(r.fields.description).toBe("desc");
    expect(r.entities[0].names).toEqual(["example.com"]);
    expect(r.type).toBe("link");
    expect(mapWeb("https://x.com", "<title>Only</title>").title).toBe("Only");
  });

  it("marks news articles by og:type and uses the outlet as site", () => {
    const html = '<meta property="og:type" content="article"><meta property="og:site_name" content="한겨레">';
    const r = mapWeb("https://www.hani.co.kr/a/1", html);
    expect(r.fields.format).toBe("article");
    expect(r.entities[0].names).toEqual(["한겨레"]);
  });

  it("maps Kakao books with ISBN-13 and translators", () => {
    const r = mapKakaoBook({
      title: "채식주의자",
      authors: ["한강"],
      translators: [],
      publisher: "창비",
      datetime: "2007-10-30T00:00:00.000+09:00",
      isbn: "8936433598 9788936433598",
      thumbnail: "https://search1.kakaocdn.net/x",
      url: "https://search.daum.net/x",
    });
    expect(r).toMatchObject({
      type: "book",
      cover: "https://search1.kakaocdn.net/x",
      fields: { publisher: "창비", published: "2007-10-30", isbn: "9788936433598" },
    });
    expect(r.entities[0].names).toEqual(["한강"]);
    expect(mapKakaoBook({ title: "x", isbn: " 9781234567897" }).fields.isbn).toBe("9781234567897");
    expect(mapKakaoBook({ title: "x", isbn: "1234567890 " }).fields.isbn).toBe("1234567890");
  });

  it("maps Spotify tracks with all artists and keeps the first artist id for genres", () => {
    const r = mapSpotifyTrack({ id: "t", name: "Love wins all", artists: [{ id: "a1", name: "아이유" }, { id: "a2", name: "V" }] });
    expect(r.entities[0].names).toEqual(["아이유", "V"]);
    expect(r.refs).toEqual({ spotifyArtist: "a1" });
    expect(withSpotifyGenres(r, ["k-pop", "k-ballad", "korean pop", "x"]).entities[1].names).toEqual(["k-pop", "k-ballad", "korean pop"]);
    expect(renderRecord(r, {}, { myTags: [], memo: "", created: "2026-12-13", ai: true })).not.toContain("spotifyArtist");
  });
});

describe("images", () => {
  it("prefers MIME type, then name, then png", () => {
    expect(imageExt("a.gif", "image/jpeg")).toBe("jpg");
    expect(imageExt("https://x/a.webp?s=1")).toBe("webp");
    expect(imageExt("noext")).toBe("png");
  });

  it("embeds a vault image and links it in frontmatter", () => {
    const md = renderRecord(
      { type: "meme", title: "짤", cover: "Marginalia/Memes/images/짤.png", fields: {}, entities: [] },
      {},
      { myTags: [], memo: "", created: "2026-12-13", ai: true },
    );
    expect(md).toContain('cover: "[[Marginalia/Memes/images/짤.png]]"');
    expect(md).toContain("![[Marginalia/Memes/images/짤.png]]");
    const book = renderRecord(
      { type: "book", title: "책", cover: "https://x/c.jpg", fields: {}, entities: [] },
      {},
      { myTags: [], memo: "", created: "2026-12-13", ai: true },
    );
    expect(book).toContain("![cover|200](https://x/c.jpg)");
  });
});

describe("related notes", () => {
  it("are linked in the body, not as a property", () => {
    const md = renderRecord(
      { type: "book", title: "사랑의 기술", fields: {}, entities: [] },
      {},
      { myTags: [], memo: "메모", created: "2026-12-13", related: ["소유냐 존재냐", "소유냐 존재냐"], ai: true },
    );
    expect(md).not.toContain("related:");
    expect(md).toMatch(/## Memo\n\n메모\n\n## Related\n\n- \[\[소유냐 존재냐\]\]\n$/);
  });
});

describe("videos (movies & series) & Netflix", () => {
  it("maps TMDB search results to video records and skips people", () => {
    const tv = mapTmdbSearch({ id: 1, media_type: "tv", name: "오징어 게임", original_name: "오징어 게임", first_air_date: "2021-09-17", poster_path: "/p.jpg" });
    expect(tv).toMatchObject({
      type: "video",
      url: "https://www.themoviedb.org/tv/1",
      cover: "https://image.tmdb.org/t/p/w500/p.jpg",
      fields: { format: "series", released: "2021-09-17", tmdb: 1, original: undefined },
    });
    expect(mapTmdbSearch({ id: 4, media_type: "movie", title: "기생충" })?.fields.format).toBe("movie");
    expect(mapTmdbSearch({ id: 2, media_type: "person", name: "x" })).toBeUndefined();
    expect(mapTmdbSearch({ id: 4, title: "기생충" })).toBeUndefined();
  });

  it("adds director/creator, top 3 cast and genres from details", () => {
    const movie = mapTmdbSearch({ id: 3, media_type: "movie", title: "기생충" })!;
    const r = withTmdbDetail(movie, {
      genres: [{ name: "드라마" }],
      credits: {
        cast: [{ name: "송강호" }, { name: "이선균" }, { name: "조여정" }, { name: "최우식" }],
        crew: [{ name: "봉준호", job: "Director" }, { name: "홍경표", job: "Director of Photography" }],
      },
    });
    expect(r.entities.map((e) => [e.key, e.names])).toEqual([
      ["directors", ["봉준호"]],
      ["cast", ["송강호", "이선균", "조여정"]],
      ["genres", ["드라마"]],
    ]);
  });

  it("cleans Netflix page titles and tags the platform", () => {
    expect(cleanNetflixTitle("오징어 게임, 지금 시청하세요 | 넷플릭스 공식 사이트")).toBe("오징어 게임");
    expect(cleanNetflixTitle("Watch Squid Game | Netflix Official Site")).toBe("Squid Game");
    const r = mapNetflix("https://www.netflix.com/title/1", '<meta property="og:title" content="오징어 게임, 지금 시청하세요 | 넷플릭스 공식 사이트">');
    expect(r).toMatchObject({ type: "video", title: "오징어 게임" });
    expect(r.entities).toEqual([{ key: "platforms", kind: "Platforms", names: ["Netflix"] }]);
  });
});

describe("games (IGDB)", () => {
  it("maps a game with its Korean title, developer, genres and platforms", () => {
    const r = mapIgdbGame({
      id: 17000,
      name: "Stardew Valley",
      url: "https://www.igdb.com/games/stardew-valley",
      first_release_date: 1456444800,
      cover: { image_id: "abc" },
      genres: [{ name: "Simulator" }, { name: "Role-playing (RPG)" }],
      platforms: [{ name: "PC (Microsoft Windows)" }, { name: "Nintendo Switch" }],
      involved_companies: [
        { developer: true, company: { name: "ConcernedApe" } },
        { developer: false, company: { name: "Chucklefish" } },
      ],
      game_localizations: [{ name: "Stardew Valley", region: { identifier: "europe" } }],
      alternative_names: [{ name: "스타듀 밸리", comment: "Korean title" }],
    });
    expect(r).toEqual({
      type: "game",
      title: "스타듀 밸리",
      url: "https://www.igdb.com/games/stardew-valley",
      cover: "https://images.igdb.com/igdb/image/upload/t_cover_big/abc.jpg",
      fields: { original: "Stardew Valley", developer: "ConcernedApe", released: "2016-02-26", igdb: 17000 },
      entities: [
        { key: "genres", kind: "Genres", names: ["Simulator", "Role-playing (RPG)"] },
        { key: "platforms", kind: "Platforms", names: ["PC (Microsoft Windows)", "Nintendo Switch"] },
      ],
    });
  });

  it("keeps the original name when IGDB has no Korean title", () => {
    const r = mapIgdbGame({ id: 1, name: "Hades", alternative_names: [{ name: "Hades", comment: "Korean title" }] });
    expect(r).toMatchObject({ title: "Hades", cover: undefined, fields: { original: undefined, developer: undefined, released: undefined } });
  });

  it("builds a search body without breaking on quotes", () => {
    expect(igdbSearchBody(' Baldur\'s "Gate" 3 ')).toBe(
      'search "Baldur\'s  Gate  3"; fields name,url,first_release_date,cover.image_id,genres.name,platforms.name,' +
        "involved_companies.developer,involved_companies.company.name,game_localizations.name,game_localizations.region.identifier," +
        "alternative_names.name,alternative_names.comment; where version_parent = null; limit 10;",
    );
  });
});

describe("series credits", () => {
  it("uses creators instead of directors for series", () => {
    const tv = mapTmdbSearch({ id: 1, media_type: "tv", name: "오징어 게임" })!;
    const r = withTmdbDetail(tv, { created_by: [{ name: "황동혁" }] });
    expect(r.entities[0]).toEqual({ key: "creators", kind: "People", names: ["황동혁"] });
  });
});

describe("AI suggestions", () => {
  const link = mapYoutube("https://youtu.be/a", { title: "[MV] IU(아이유) _ Through the Night(밤편지)", author_name: "1theK" });
  const ctx = { tags: ["새벽감성"], entities: { People: ["아이유"] }, titles: ["Palette - 아이유", "기생충"] };

  it("keeps only real tags/aliases/related and drops known or invalid entities", () => {
    const s = normalizeSuggestion(
      {
        tags: ["#새벽감성", "비 오는 날", ""],
        entities: [
          { kind: "People", name: "IU" },
          { kind: "Channels", name: "1theK" }, // already known from the API
          { kind: "Planet", name: "x" }, // invalid kind
        ],
        aliases: [
          { name: "IU", existing: "아이유" },
          { name: "BTS", existing: "방탄소년단" }, // not in the vault
        ],
        song: { title: "밤편지", artist: "아이유" },
        related: ["Palette - 아이유", "없는 노트"],
      },
      link,
      ctx,
    );
    expect(s.tags).toEqual(["새벽감성", "비-오는-날"]);
    expect(s.entities).toEqual([{ kind: "People", name: "IU" }]);
    expect(s.aliases).toEqual({ IU: "아이유" });
    expect(s.song).toEqual({ title: "밤편지", artist: "아이유" });
    expect(s.related).toEqual(["Palette - 아이유"]);
  });

  it("drops the metadata source service as an entity", () => {
    const song = { type: "song" as const, title: "좋은 날", url: "https://open.spotify.com/track/x", fields: {}, entities: [] };
    const s = normalizeSuggestion(
      { entities: [{ kind: "Platforms", name: "Spotify" }, { kind: "Genres", name: "K-Pop" }] },
      song,
      ctx,
    );
    expect(s.entities).toEqual([{ kind: "Genres", name: "K-Pop" }]);
  });

  it("tolerates garbage and only offers song conversion for links", () => {
    const book = mapKakaoBook({ title: "책" });
    const s = normalizeSuggestion({ tags: "x", entities: null, song: { title: "a", artist: "b" } }, book, ctx);
    expect(s).toEqual({ tags: [], entities: [], aliases: {}, song: null, related: [] });
  });

  it("merges AI entities into the record's own keys", () => {
    expect(entityKey("song", "People")).toBe("artists");
    expect(entityKey("link", "People")).toBe("people");
    const merged = mergeEntities(link, [
      { kind: "People", name: "아이유" },
      { kind: "Sites", name: "Naver" },
    ]);
    expect(merged.entities.find((e) => e.key === "people")?.names).toEqual(["아이유"]);
    expect(merged.entities.find((e) => e.key === "site")?.names).toEqual(["YouTube", "Naver"]);
    expect(link.entities.find((e) => e.key === "site")?.names).toEqual(["YouTube"]); // not mutated
  });
});

describe("YouTube AI (Gemini)", () => {
  const yt = mapYoutube("https://youtu.be/gCnID8tb39k?si=x", { title: "리만가설", author_name: "코딩애플" });

  it("passes the YouTube URL as a video with existing tags, only for YouTube", () => {
    const req = buildAnalysisRequest({ ...yt, url: yt.url! }, ["수학"]);
    expect(req.input).toContainEqual({ type: "video", uri: "https://youtu.be/gCnID8tb39k?si=x" });
    expect(req.input[0]).toEqual({ type: "text", text: JSON.stringify({ title: "리만가설", existing_tags: ["수학"] }) });
    expect(isYoutube("https://www.youtube.com/watch?v=a")).toBe(true);
    expect(isYoutube("https://m.youtube.com/watch?v=a")).toBe(true);
    expect(isYoutube("https://blog.example.com/youtube.com")).toBe(false);
    expect(isYoutube("not a url")).toBe(false);
  });

  it("reads tags and summary from interaction steps", () => {
    const out = JSON.stringify({ tags: ["수학", "#소수 "], summary: [" - 첫째 ", "둘째", " ", "3", "4", "5", "6"] });
    const res = parseAnalysis({
      status: "completed",
      steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: out }] }],
    });
    expect(res).toEqual({ tags: ["수학", "소수"], summary: ["첫째", "둘째", "3", "4", "5"] });
    expect(parseAnalysis({ status: "completed", steps: [] })).toBeNull();
    const empty = JSON.stringify({ tags: [], summary: [] });
    expect(parseAnalysis({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: empty }] }] })).toBeNull();
    expect(() => parseAnalysis({ status: "failed", errors: [{ message: "video unavailable" }] })).toThrow("video unavailable");
  });

  it("renders the summary as a collapsed bullet callout after the memo", () => {
    const md = renderRecord(yt, {}, {
      myTags: [],
      memo: "좋았다",
      created: "2026-12-13",
      ai: true,
      summary: ["첫째", "둘째", "셋째"],
    });
    expect(md).toMatch(/좋았다\n\n> \[!ai\]- AI 요약\n> - 첫째\n> - 둘째\n> - 셋째\n$/);
  });
});

describe("kind of a typed text (AI)", () => {
  it("keeps only known kinds and falls back to the typed text as the query", () => {
    expect(parseKind({ kind: "video", query: " 인터스텔라 " }, "인터스텔라 영화")).toEqual({ kind: "video", query: "인터스텔라" });
    expect(parseKind({ kind: "movie", query: "x" }, "x")).toBeNull(); // movies and series are one "video" kind
    expect(parseKind({ kind: "book", query: "" }, " 사랑의 기술 ")).toEqual({ kind: "book", query: "사랑의 기술" });
    expect(parseKind({ kind: "quote", query: "" }, "사랑은 동사다")).toBeNull(); // 일기/문장 are made by hand
    expect(parseKind({ kind: "tip", query: "맥북 배터리 관리" }, "맥북 배터리는 80%까지만 충전")).toEqual({ kind: "tip", query: "맥북 배터리 관리" });
    expect(parseKind({ kind: "game", query: "젤다의 전설" }, "젤다의 전설 게임")).toEqual({ kind: "game", query: "젤다의 전설" });
    expect(parseKind({ kind: "podcast", query: "x" }, "x")).toBeNull();
  });

  it("sends only the start of long text", () => {
    expect(classifyInput("가".repeat(500))).toHaveLength(200);
  });
});

describe("short videos are memes", () => {
  it("recognizes Shorts, Reels and TikTok videos", () => {
    expect(isShortVideo("https://www.youtube.com/shorts/abc123")).toBe(true);
    expect(isShortVideo("https://www.instagram.com/reel/xyz/")).toBe(true);
    expect(isShortVideo("https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(isShortVideo("https://www.youtube.com/watch?v=abc")).toBe(false);
    expect(isShortVideo("https://www.instagram.com/someone/")).toBe(false);
  });

  it("embeds a Shorts meme as a vertical player", () => {
    const r = { ...mapYoutube("https://youtube.com/shorts/abc-1?si=x", { title: "웃긴 영상" }), type: "meme" as const };
    expect(renderRecord(r, {}, { myTags: [], memo: "", created: "2026-12-13", ai: true })).toContain(
      '<iframe src="https://www.youtube.com/embed/abc-1" width="315" height="560"',
    );
  });
});

describe("templates", () => {
  const book = { type: "book" as const, title: "사랑의 기술", fields: {}, entities: [] };
  const input = { myTags: ["고전"], memo: "좋았다", created: "2026-12-13", related: ["소유냐 존재냐"], ai: true };

  it("fills placeholders, adds the template's properties without overriding ours, and merges its tags", () => {
    const md = renderRecord(book, {}, input, {
      fm: { rating: null, type: "x", tags: ["독서"] },
      body: "# {{title}}\n\n{{memo}}\n\n{{summary}}\n\n{{related}}\n\n{{unknown}}\n",
    });
    expect(md).toContain('type: "book"');
    expect(md).toContain("rating:\n");
    expect(md).toContain('my_tags:\n  - "독서"\n  - "고전"');
    expect(md).toMatch(/---\n\n# 사랑의 기술\n\n좋았다\n\n## Related\n\n- \[\[소유냐 존재냐\]\]\n\n\{\{unknown\}\}\n$/);
  });

  it("fills quote templates", () => {
    const md = renderQuote(
      { text: "사랑은 기술이다", book: "사랑의 기술", page: "12", tags: [], memo: "", created: "2026-12-13", consumed: "2026-12-13" },
      { fm: {}, body: "{{quote}}\n\n({{book}} p.{{page}})\n\n{{memo}}" },
    );
    expect(md).toMatch(/---\n\n> 사랑은 기술이다\n\n\(\[\[사랑의 기술\]\] p\.12\)\n$/);
  });
});

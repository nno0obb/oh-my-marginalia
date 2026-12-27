---
name: video
description: Make an oh-my-marginalia video note (movie, drama, series, documentary, animation, variety show) from the user's description. Use when the user runs /oh-my-marginalia:video or asks to record a movie or series ("이 영화 기록해줘").
argument-hint: "<영화·드라마 제목, 그리고 느낀 점>"
---

# Record a video in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Videos/`, `type: "video"`. Movies and series are both videos.
- Fields: `format` (`movie` or `series`), `original` (original title when it differs), `released` (release / first air date), `tmdb` (TMDB ID). `url` = the TMDB page (`https://www.themoviedb.org/movie/<id>` or `/tv/<id>`); `cover` = the poster.
- Entities: `directors` for a movie or `creators` for a series (People), `cast` (People, top 3), `genres` (Genres), `platforms` (Platforms) only when the user says where they watched it (넷플릭스, 디즈니+ …).

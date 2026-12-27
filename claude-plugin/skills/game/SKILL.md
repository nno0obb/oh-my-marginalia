---
name: game
description: Make an oh-my-marginalia game note (PC, console or mobile game) from the user's description. Use when the user runs /oh-my-marginalia:game or asks to record a game ("이 게임 기록해줘").
argument-hint: "<게임 제목, 그리고 느낀 점>"
---

# Record a game in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Games/`, `type: "game"`.
- Fields: `original` (the original name when the title is the Korean one), `developer` (developer studios, comma-separated — a plain property, not an entity), `released` (first release date), `igdb` (IGDB game ID). `url` = the IGDB page (`https://www.igdb.com/games/<slug>`), or the official/store page; `cover` = the cover art.
- Entities: `genres` (Genres), `platforms` (Platforms: the platforms the game is on; when the user says which one they played, put that one first).

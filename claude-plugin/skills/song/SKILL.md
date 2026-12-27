---
name: song
description: Make an oh-my-marginalia song note from the user's description (title, artist, what they felt). Use when the user runs /oh-my-marginalia:song or asks to record a song ("이 노래 기록해줘").
argument-hint: "<곡 제목 - 아티스트, 그리고 느낀 점>"
---

# Record a song in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Songs/`, `type: "song"`. File name `<title> - <first artist>`.
- Entities: `artists` (People), `genres` (Genres, up to 3).
- Fields: `album`, `released` (`YYYY-MM-DD`, or the year if that's all you can confirm), `spotify` (the Spotify track ID). `url` = the Spotify track page; `cover` = the album art.
- With a `spotify` ID, `{{media}}` is the Spotify player.

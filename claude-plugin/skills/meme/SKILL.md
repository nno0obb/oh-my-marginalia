---
name: meme
description: Make an oh-my-marginalia meme note (an image, or a YouTube Short / Reel / TikTok) from the user's description. Use when the user runs /oh-my-marginalia:meme or asks to save a meme ("이 짤 저장해줘").
argument-hint: "<이미지 URL·파일 경로 또는 쇼츠 URL, 그리고 메모>"
---

# Record a meme in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Memes/`, `type: "meme"`, no `wish`, no `consumed`.
- It needs an image (URL or local file) or a short-video URL; without one, ask.
- `title`: a short Korean title from the user's words (what the meme is), not the file name.
- Image: download or copy it to `<root>/Memes/images/<title>.<ext>` (extension from the content type or file name; add ` (2)` … if taken). `cover` = that vault path written as a link, `"[[Memes/images/<file>]]"` (path relative to the vault); `url` = the source page if any. `{{media}}` = `![[<vault path>]]` (full size).
- YouTube Shorts: `url` = the Shorts URL, `{{media}}` = `<iframe src="https://www.youtube.com/embed/<id>" width="315" height="560" frameborder="0" allowfullscreen></iframe>`. Reels / TikTok: `url` and `cover` (`og:image`) only.
- Entities: `site` (Sites) when it came from a site (YouTube, Instagram …).

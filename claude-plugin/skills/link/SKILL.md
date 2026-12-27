---
name: link
description: Make an oh-my-marginalia link note (YouTube video, article, blog post, any web page) from a URL and the user's description. Use when the user runs /oh-my-marginalia:link or asks to save a link ("이 링크 기록해줘").
argument-hint: "<URL, 그리고 메모>"
---

# Record a link in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- A link needs a URL; without one, ask for it.
- Folder `Links/`, `type: "link"`. Fetch the page: `title` = `og:title` (else `<title>`), `cover` = `og:image`, `url` = the URL.
- Fields: `format` (`video` for YouTube and other video pages, `article` for articles), `description` (`og:description`).
- Entities: `site` (Sites: `og:site_name`, else the host — e.g. `YouTube`, `한겨레`), and for YouTube `channel` (Channels: the channel name).
- YouTube Shorts, Instagram Reels and TikTok videos are memes: use `/oh-my-marginalia:meme` instead (say so and ask).

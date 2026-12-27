# Writing an oh-my-marginalia note from a description

Shared by the per-type skills (`song`, `video`, `book`, `game`, `link`, `meme`, `tip`, `diary`, `quote`). The skill fixes the **type**; the user's words after the command describe the item (title, maybe the artist/author/date, and what they thought). Make the note the oh-my-marginalia Obsidian plugin would make, so it sits with the plugin's own notes (graph, tags, Bases). Obsidian does not need to be running.

## 1. Find the vault

1. Obsidian's vault list: `~/Library/Application Support/obsidian/obsidian.json` (macOS), `~/.config/obsidian/obsidian.json` (Linux), `%APPDATA%\obsidian\obsidian.json` (Windows); `vaults.*.path` are the vault folders.
2. The vault is the one with `.obsidian/plugins/oh-my-marginalia/`. Several or none: ask.
3. Root: `root` in `<vault>/.obsidian/plugins/oh-my-marginalia/data.json`, default `Marginalia`; `"."`, `"/"` or empty = the vault folder itself.
4. Template folder: `folder` in `<vault>/.obsidian/templates.json`, default `_templates`.
5. Folders whose name starts with `_` (`_templates`, `_inbox`, …) are backstage: never read them as notes, never write notes into them.

If the vault is outside the current project, say the path you will write before writing.

## 2. Read the description

From the user's words take:

- **What it is**: the title, plus whatever identifies it (artist, author, year, platform).
- **Memo**: the user's own thoughts, feelings and notes. Keep their words; fix only obvious typos. Don't add opinions, praise or summaries of the work.
- **My tags**: words the user marked as tags (`#위로`, `태그: 위로, 새벽`).
- **When**: a date they mention ("어제 봤다", "12/20에 읽음") → `consumed` as `YYYY-MM-DD`. Default: today.
- **Wishlist**: if they haven't done it yet and want to ("보고 싶다", "읽어볼 것", "위시") → `wish: true` and no `consumed`.

If the item can't be identified (the title matches several works — remakes, same-titled songs, a series vs. a movie), list the candidates and ask. If there is no title at all, ask.

## 3. Metadata

Fill the type's fields (see the skill) from what you can verify: look the item up on the web (official site, store or database page: Spotify, TMDB, Kakao/Daum 책, IGDB, Steam …). Use that page as `url` and its `og:image` as `cover`. **Never guess**: leave out any field, ID or URL you could not confirm. Titles in Korean where the work has an official Korean title; keep the original in `original` when they differ.

## 4. Entities

Entity frontmatter keys (`artists`, `authors`, `directors`, `cast`, `genres`, `platforms`, `channel`, `site`, `people` …) hold wiki links to **entity notes** in `<root>/Entities/<Group>/`. Entity notes are also the subjects that tags and Related sections point to (tools, concepts, topics).

- **Names in English, Korean in `aliases`** — genres, platforms, sites and other concepts are named in English (`Action`, `Adventure`, `Nintendo Switch`) with their Korean names as aliases (`액션`, `어드벤처`, `닌텐도 스위치`). People, channels and Korean-only names keep the name they are known by (`아이유`, `봉준호`), with other spellings as aliases.
- Reuse an existing note when its file name or one of its `aliases` matches (ignoring case) — look through every group folder under `<root>/Entities/`, so one name never has two notes. If an existing note is the same thing under another spelling (`IU` = `아이유`), link it and add the new spelling to its `aliases`.
- Otherwise create `<root>/Entities/<Group>/<English name>.md`, `kind: <Group>`. Groups — record metadata: `People`, `Channels`, `Sites`, `Platforms` (OSes, consoles, streaming services: `macOS`, `Nintendo Switch`, `Netflix`), `Genres` (genres of works: `Action`, `Novel`, `Indie Game`); subjects: `Software` (tools, apps, services, languages: `uv`, `Python`, `Git`), `Computing` (tech concepts: `CLI`, `Package Manager`), `Economy`, `Society`, `Mind`, `Life`, `Humanities`. Pick the closest; add a group only when none fits:

```markdown
---
type: entity
kind: Genres
aliases:
  - "액션"
---
```

  Omit `aliases` when there is no other name. When the file name had to change (see file names below), add the original name to `aliases` too (`Xbox Series X S` → `Xbox Series X|S`).
- Never add the service the metadata came from (Spotify, TMDB, IGDB, Kakao …) as an entity.

## 5. Tags

- **ai_tags**: 3–5 topics about mood, theme or genre-like traits, each written as an **English tag followed by its Korean tag** when the topic has a common Korean word (`Terminal`, `터미널`, `Version-Control`, `버전-관리`, `Indie-Game`, `인디-게임`); proper names — tools, languages, services, brands, acronyms (`Python`, `Git`, `macOS`, `CLI`, `AI`) — are the English tag alone. Spaces → `-`, no `#`, no entity names (no artist/author names). Reuse existing tags (`tags` in frontmatter under `<root>/`, a grep is enough) exactly when they fit.
- Every English tag has an entity note `<root>/Entities/<Group>/<English name>.md` (`Indie-Game` → `Genres/Indie Game.md`; groups as in section 4) with the Korean name in `aliases`; create missing ones in the `relink_all` subject-note format (`type: entity`, `kind: <Group>`, `aliases`, `tags` = `ai_tags` = its category pair such as `Game`, `게임`, `my_tags: []`, `## Related` linking the category), and the category note too.
- **my_tags**: the user's tags, then `미확인` (marks a note made by Claude that the user hasn't reviewed yet).
- **tags** = `my_tags` ∪ `ai_tags`, my_tags first, no duplicates.
- Skip all AI tags (and leave `ai: false`) if the user says not to use AI for this note.

## 6. The note

Path: `<root>/<Folder>/<file name>.md` (folder per type in the skill). **File name**: the title (songs: `<title> - <first artist>`) with `?` → `？`, `\ / : * " < > | # ^ [ ]` → a space, spaces collapsed, trimmed, max 100 characters. If the file already exists, show it and ask whether to add the memo to it instead.

Frontmatter, in this order, dropping empty values (except `my_tags` / `ai_tags`, written as `[]` when empty):

```yaml
---
type: "<type>"
title: "<title>"
<entity key>:
  - "[[<entity note>]]"
<type fields>
url: "<url>"
cover: "<image url>"
created: "<today YYYY-MM-DD>"
consumed: "<YYYY-MM-DD>"
updated: "<today YYYY-MM-DD>"
tags:
  - "<tag>"
my_tags:
  - "<tag>"
ai_tags:
  - "<tag>"
ai: true
wish: false
---
```

Strings are JSON-quoted, numbers bare, lists one `- "item"` per line.

Body: `<template folder>/<type>_template.md` if it exists, else

```markdown
{{media}}

## Memo

{{memo}}

{{related}}

{{summary}}
```

- `{{media}}`: a song with a Spotify track ID → `<iframe src="https://open.spotify.com/embed/track/<id>" width="100%" height="152" frameborder="0" allow="encrypted-media"></iframe>`; otherwise the cover as `![cover|200](<cover url>)`; nothing without a cover.
- `{{memo}}`: the memo (section 2).
- `{{related}}`: `## Related` with up to 5 existing notes clearly related (same artist/author/developer/series, same subject), one `- [[<note>]]` per line; empty when none.
- `{{summary}}`: empty unless the skill says otherwise.
- `{{title}}`, `{{date}}` (today) as given; leave unknown `{{…}}` as is.
- Template frontmatter properties we don't set ourselves go after ours (its `tags` join `my_tags`).
- Collapse runs of 3+ blank lines into one; end with a single newline.

## 7. Report

One or two lines: the note path, title, the main metadata found (and what couldn't be confirmed), and the tags. Don't paste the note back.

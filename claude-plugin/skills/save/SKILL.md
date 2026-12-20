---
name: save
description: Save something learned in this conversation (a how-to, fix, command, setting or piece of advice) as an oh-my-marginalia tip note, or sentences from a book as quote notes, in the user's Obsidian vault. Use when the user asks to save, archive or record the conversation or an answer to marginalia / Obsidian ("marginalia에 저장", "팁으로 남겨줘", "이거 기록해줘").
argument-hint: "[what to save, e.g. 방금 Redis 비밀번호 변경 방법]"
---

# Save to oh-my-marginalia

Write one **tip** note straight into the vault, in the same format the oh-my-marginalia Obsidian plugin writes, so it shows up next to the plugin's own notes (graph, tags, Bases). Obsidian does not need to be running.

What to save: `$ARGUMENTS`, or if empty, the main takeaway of this conversation. One topic per note; if the conversation covers several unrelated topics, ask which to save (or save one note each if the user says so).

## 1. Find the vault

1. Read Obsidian's vault list: `~/Library/Application Support/obsidian/obsidian.json` (macOS), `~/.config/obsidian/obsidian.json` (Linux) or `%APPDATA%\obsidian\obsidian.json` (Windows). `vaults.*.path` are the vault folders.
2. The vault is the one with `.obsidian/plugins/oh-my-marginalia/`. If several have it, or none, ask the user which vault to use.
3. Root folder: `root` in `<vault>/.obsidian/plugins/oh-my-marginalia/data.json`, default `Marginalia`. `"."`, `"/"` or empty means the vault folder itself (notes go to `<vault>/Tips/`).
4. Template folder: `folder` in `<vault>/.obsidian/templates.json`, default `Templates`.

Writing into the vault is outside the current project: tell the user the path you are about to write before writing.

## 2. Gather vault context (to link and tag consistently)

- Existing tags: the `tags` lists in the frontmatter of notes under `<vault>/<root>/` (skip notes with `ai: false`). A grep over frontmatter is enough; don't read whole notes.
- Existing note titles: file names (without `.md`) under `<vault>/<root>/`, excluding `Entities/`, `Keywords/`, the template folder and `*_template.md`.

## 3. Write the note

Path: `<vault>/<root>/Tips/<file name>.md`

- **title**: short Korean title naming the subject and the task, e.g. `Redis 비밀번호 변경`, `Git 커밋 메시지 수정`.
- **file name**: the title with `?` replaced by the full-width `？` and `\ / : * " < > | # ^ [ ]` replaced by a space, spaces collapsed, trimmed, max 100 characters.
- If the file already exists, show it to the user and ask whether to add to it instead of creating a new one.

Content:

```markdown
---
type: "tip"
title: "<title>"
url: "<source URL, only if the tip came from one page>"
created: "<today YYYY-MM-DD>"
updated: "<today YYYY-MM-DD>"
tags:
  - "<every tag in my_tags and ai_tags>"
my_tags:
  - "미확인"
ai_tags:
  - "<tag>"
ai: true
wish: false
---

## Memo

<the tip itself>

## Related

- [[<existing note title>]]

> [!ai]- AI 요약
> - <key point>
```

Rules:

- **Frontmatter**: values JSON-quoted as above; omit `url` when there is none. `my_tags` is always just `미확인` (marks it as not yet reviewed by the user); `tags` = `my_tags` ∪ `ai_tags`.
- **ai_tags**: 3–5 short Korean tags about the topic. One of them is the tool, technology or subject the tip is about (e.g. `Redis`, `Git`, `맥북`) so tips on one subject group together. Reuse existing tags exactly when they fit. No `#`, no spaces (use `-`).
- **Memo**: the tip as the user would want to find it later — the steps, exact commands, settings and caveats from the conversation, in order. Use code blocks for commands. Only what was established in the conversation; don't pad it with generic advice. Keep it to what's worth re-reading, not a transcript.
- **Related**: first a link to each tech stack the tip uses (tool, language, platform, e.g. `[[uv]]`, `[[Python]]`, `[[macOS]]`) — these are keyword notes in `<vault>/<root>/Keywords/` (English file name, Korean name in `aliases`); reuse an existing one (match its file name or an alias), or create it with `type: entity`, `kind: Keywords`, `aliases` and `my_tags: []`. Then up to 5 existing note titles that are clearly related (same tool, same problem). Omit the whole section if none.
- **AI 요약**: 3–5 one-line key points of the memo. Keep the callout exactly `> [!ai]- AI 요약`.
- **Template**: if `<vault>/<template folder>/tip_template.md` exists, follow it instead of the body above: fill `{{title}} {{date}} {{memo}} {{related}} {{summary}}` (`{{summary}}` = the callout, `{{related}}` = the Related section, `{{media}}` = empty), leave unknown `{{…}}` as is, and add its extra frontmatter properties after the ones above (ours win; its `tags` join `my_tags`).
- Collapse runs of 3+ blank lines to one blank line; end the file with a single newline.

### Book quotes

If what to save is sentences from a book, write one **quote** note per sentence (or passage) instead of a tip.

- Path: `<vault>/<root>/Quotes/<book> - @<NNN>.md` — `<book>` is the book note's file name, `NNN` a per-book number zero-padded to 3 digits (`모순 - @001`), continuing after the highest existing `<book> - @NNN` in `Quotes/`, in the order the quotes appear in the source.
- Book note: `<vault>/<root>/Books/<book>.md`. If it doesn't exist, create a minimal one (frontmatter `type: "book"`, `title`, `created`, `updated`, `my_tags: []`, `ai_tags: []`, `wish: false`; body from `book_template.md` with every `{{…}}` empty, or `## Memo`).
- Content (body from `quote_template.md` if it exists, filling `{{quote}} {{source}} {{memo}} {{book}} {{page}} {{date}}`):

```markdown
---
type: "quote"
book: "[[<book>]]"
page: "<page, omit if unknown>"
created: "<YYYY-MM-DD>"
updated: "<YYYY-MM-DD>"
my_tags: []
---

> <quote, every line prefixed with "> ">

— [[<book>]], p.<page>

<memo, if any>
```

- Copy the quote text exactly; don't add tags or AI summary. Before writing many notes, say how many and to which folder.

## 4. Report

Tell the user the note path, its title and tags, in one or two lines. Don't paste the whole note back.

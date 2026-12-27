---
name: save_claude_session
description: Save the current Claude Code session (what was asked, what was done, the commands, decisions and results) as one oh-my-marginalia tip note in the user's Obsidian vault. Use when the user asks to save, archive or record this session or conversation to marginalia / Obsidian ("이 세션 저장해줘", "marginalia에 저장", "대화 기록해줘").
argument-hint: "[optional title or focus, e.g. Redis 비밀번호 변경]"
---

# Save this Claude session to oh-my-marginalia

Turn **the current Claude Code session** into one **tip** note in the vault, in the same format the oh-my-marginalia Obsidian plugin writes, so it shows up next to the plugin's own notes (graph, tags, Bases). Obsidian does not need to be running.

Hint from the user: `$ARGUMENTS` — if given, use it as the title or as the part of the session to focus on. Otherwise cover the whole session, everything before this command.

## 1. Find the vault

1. Read Obsidian's vault list: `~/Library/Application Support/obsidian/obsidian.json` (macOS), `~/.config/obsidian/obsidian.json` (Linux) or `%APPDATA%\obsidian\obsidian.json` (Windows). `vaults.*.path` are the vault folders.
2. The vault is the one with `.obsidian/plugins/oh-my-marginalia/`. If several have it, or none, ask the user which vault to use.
3. Root folder: `root` in `<vault>/.obsidian/plugins/oh-my-marginalia/data.json`, default `Marginalia`. `"."`, `"/"` or empty means the vault folder itself (notes go to `<vault>/Tips/`).
4. Template folder: `folder` in `<vault>/.obsidian/templates.json`, default `_templates`. Folders whose name starts with `_` (`_templates`, `_inbox`, …) are backstage — not published, never notes: don't read them as notes or write notes into them.

Writing into the vault may be outside the current project: tell the user the path you are about to write before writing.

## 2. Gather vault context (to link and tag consistently)

- Existing tags: the `tags` lists in the frontmatter of notes under `<vault>/<root>/` (skip notes with `ai: false`). A grep over frontmatter is enough; don't read whole notes.
- Existing note titles: file names (without `.md`) under `<vault>/<root>/`, excluding `Entities/`, folders starting with `_` and `*_template.md`.

## 3. Write the note

Path: `<vault>/<root>/Tips/<file name>.md`

- **title**: short Korean title naming what the session was about and what got done, e.g. `Redis 비밀번호 변경`, `oh-my-marginalia 스킬 이름 변경`.
- **file name**: the title with `?` replaced by the full-width `？` and `\ / : * " < > | # ^ [ ]` replaced by a space, spaces collapsed, trimmed, max 100 characters.
- If the file already exists, show it to the user and ask whether to add to it instead of creating a new one.

Content:

```markdown
---
type: "tip"
title: "<title>"
url: "<source URL, only if the session was about one page>"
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

<the session, see below>

## Related

- [[<existing note title>]]

> [!ai]- AI 요약
> - <key point>
```

Rules:

- **Frontmatter**: values JSON-quoted as above; omit `url` when there is none. `my_tags` is always just `미확인` (marks it as not yet reviewed by the user); `tags` = `my_tags` ∪ `ai_tags`.
- **ai_tags**: 3–5 topics of the session, each written as an **English tag followed by its Korean tag** when the topic has a common Korean word (`Terminal`, `터미널`, `Version-Control`, `버전-관리`, `Indie-Game`, `인디-게임`); proper names — tools, languages, services, brands, acronyms (`Python`, `Git`, `macOS`, `CLI`, `AI`) — are the English tag alone. Spaces → `-`, no `#`. One of them is the tool, technology or subject it was about (`Redis`, `Git`, `macOS`) so notes on one subject group together. Reuse existing tags exactly when they fit.
- Every English tag has an entity note in `<root>/Entities/<Group>/` (`Version-Control` → `Computing/Version Control.md`, Korean name in `aliases`; groups as in `relink_all`: Software, Computing, Platforms, Genres, Economy, Society, Mind, Life, Humanities …); create missing ones (`type: entity`, `kind: <Group>`, `aliases`, `tags` = `ai_tags` = its categories, `my_tags: []`, `## Related` linking each English category), and the category keywords too.
- **Memo**: the session as the user would want to re-read it later, in this order (skip a part that is empty):
  - `### 목표` — what the user wanted, in one or two lines.
  - `### 한 일` — the steps that worked, in order, with the exact commands (code blocks), settings and files changed. Leave out dead ends unless the lesson is worth keeping, then put them under `### 주의`.
  - `### 결정` — choices made and why.
  - `### 결과` — what was verified, and what is left to do.
  
  Only what happened in the session; don't pad it with generic advice. It is a summary, not a transcript. Never write secrets (API keys, tokens, passwords, cookies, private keys, personal data) — mask them (`sk-****`).
- **Related**: first a link to each tech stack the session used (tool, language, platform, e.g. `[[uv]]`, `[[Python]]`, `[[macOS]]`) — these are entity notes in `<vault>/<root>/Entities/<Group>/` (usually `Software/`, `Computing/` or `Platforms/`) (English file name, Korean name in `aliases`); reuse an existing one (match its file name or an alias), or create it with `type: entity`, `kind: <Group>`, `aliases` and `my_tags: []`. Then up to 5 existing note titles that are clearly related (same tool, same problem). Omit the whole section if none.
- **AI 요약**: 3–5 one-line key points of the memo. Keep the callout exactly `> [!ai]- AI 요약`.
- **Template**: if `<vault>/<template folder>/tip_template.md` exists, follow it instead of the body above: fill `{{title}} {{date}} {{memo}} {{related}} {{summary}}` (`{{summary}}` = the callout, `{{related}}` = the Related section, `{{media}}` = empty), leave unknown `{{…}}` as is, and add its extra frontmatter properties after the ones above (ours win; its `tags` join `my_tags`).
- Collapse runs of 3+ blank lines to one blank line; end the file with a single newline.

## 4. Report

Tell the user the note path, its title and tags, in one or two lines. Don't paste the whole note back.

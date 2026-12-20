---
name: relink
description: Re-analyze oh-my-marginalia notes in the user's Obsidian vault, create missing keyword entity notes (tech stacks, subjects, categories) and rebuild each note's Related links. Use when the user asks to relink, re-link or reconnect marginalia notes ("다시 링크해줘", "relink", "키워드 정리해줘"); `all` re-analyzes every note.
argument-hint: "[all | note title | folder, e.g. Tips]"
---

# Relink oh-my-marginalia notes

Read notes, find what they are about, make sure each subject has a **keyword** note, and link notes to their keywords and to each other through their `## Related` section. Obsidian does not need to be running.

Target: `$ARGUMENTS`
- `all`: every record note (`Tips/`, `Links/`, `Books/`, `Songs/`, `Videos/`, `Memes/`) and every keyword note.
- a note title or a folder: just those notes (plus the keyword notes they need).
- empty: the notes created or changed in this conversation; if there are none, ask.

`Quotes/` and `Diary/` are only relinked when named explicitly (there can be thousands of quotes). Skip notes with `ai: false`, the template folder and `*_template.md`.

## 1. Find the vault

Same as the `save` skill: Obsidian's vault list (`~/Library/Application Support/obsidian/obsidian.json` on macOS, `~/.config/obsidian/obsidian.json` on Linux, `%APPDATA%\obsidian\obsidian.json` on Windows), the vault with `.obsidian/plugins/oh-my-marginalia/`, root from `data.json` (`root`, default `Marginalia`; `"."`, `"/"` or empty = the vault folder itself), template folder from `.obsidian/templates.json` (default `Templates`).

Before writing, tell the user the vault path and how many notes you will touch. If it is more than 30, wait for their OK.

## 2. Gather context

- Keyword notes: `<root>/Entities/Keywords/*.md` — file name, `aliases`, `ai_tags`. A keyword matches a subject when its file name or one of its aliases equals it, ignoring case.
- Note titles: file names under `<root>/`, excluding `Entities/` and templates.
- Read the body of each target note; that is what you analyze.

## 3. Keyword notes

A keyword is a tool, language, platform, service or concept a note is clearly about (`uv`, `Python`, `macOS`, `Kernel`), or a category one of those belongs to (`Package Manager`, `OS`). Reuse an existing keyword before creating one; don't create near-duplicates (`Mac` vs `macOS`).

Path: `<root>/Entities/Keywords/<English name>.md` — the name in English as the subject is usually written (`Claude Code`, `VS Code`, `Fly.io`), with `\ / : * " < > | # ^ [ ]` replaced by a space and `?` by `？`.

```markdown
---
type: entity
kind: Keywords
aliases:
  - "<Korean name>"
tags:
  - "<same as ai_tags>"
my_tags: []
ai_tags:
  - "<English-Category>"
  - "<한글-분류>"
---

## Related

- [[<English Category>]]
```

- **aliases**: Korean names people actually use (`파이썬`, `운영체제`, `패키지 매니저`). Omit `aliases` when there is none (acronyms and command names such as `MCP`, `uv`, `yq`).
- **ai_tags**: 1–3 categories the keyword belongs to. Each category is written as the English keyword name with spaces → `-` (`Package-Manager`), followed by its Korean tag (`패키지-매니저`) when the category has a Korean alias. Use hyphens, never underscores or spaces. `tags` = `ai_tags`; `my_tags` stays `[]` (no `미확인` on keywords). Top-level categories (`OS`, `Cloud`, `AI`) may have none: `tags: []`, `ai_tags: []`.
- Every English tag must have its own keyword note — create the category keyword too.
- **Related**: one link per English tag (`Package-Manager` → `[[Package Manager]]`); omit the section when there are no tags.
- Existing keyword notes: fix only what's missing or broken (a tag without a keyword note, a missing Related link). Keep their aliases and tags, and leave anything the user wrote.

## 4. Related section of each note

Rebuild `## Related` in each target note:

1. Links to its keywords: the subjects of the note, most specific first (`[[uv]]`, `[[Python]]`). Don't link categories already reachable through a keyword (no `[[Package Manager]]` when `[[uv]]` is there).
2. Then up to 5 other notes that are clearly related (same tool, same problem, same book or author).

- Keep links that are already there and still resolve — the user may have added them. Drop links to notes that no longer exist.
- Use the exact note file name in `[[…]]`; never link a note to itself.
- If the note has no `## Related`, put it where the template has `{{related}}` (`<template folder>/<type>_template.md`); otherwise before the `> [!ai]- AI 요약` callout, or at the end.
- Change nothing else in the note: frontmatter, memo and summary stay as they are.

## 5. Report

In a few lines: keyword notes created (names), keyword notes fixed, notes whose Related changed, and anything skipped. Don't paste notes back.

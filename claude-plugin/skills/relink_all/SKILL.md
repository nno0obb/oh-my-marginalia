---
name: relink_all
description: Go through every oh-my-marginalia note in the user's Obsidian vault, re-tag each one with AI tags (ai_tags / tags), create missing entity notes for tech stacks, subjects and categories and rebuild each note's Related links. Use when the user asks to re-tag or relink all marginalia notes ("전체 노트 다시 태그해줘", "relink all", "AI 태그 다시 달아줘", "키워드 정리해줘").
---

# Re-tag and relink all oh-my-marginalia notes

Read every note once, find what it is about, give it fresh **AI tags**, make sure each subject has an **entity** note, and link notes to their subjects and to each other through their `## Related` section. Obsidian does not need to be running.

Targets: every record note in `Tips/`, `Links/`, `Books/`, `Songs/`, `Videos/`, `Games/`, `Memes/` and `Diary/`, plus every subject entity note (`Software`, `Computing`, … — not `People`/`Channels`/`Sites`). Skip `Quotes/` (quote notes carry no AI tags; there can be thousands), notes with `ai: false`, folders whose name starts with `_` (`_templates`, `_inbox`, … — backstage, not published) and `*_template.md`.

## 1. Find the vault

Obsidian's vault list (`~/Library/Application Support/obsidian/obsidian.json` on macOS, `~/.config/obsidian/obsidian.json` on Linux, `%APPDATA%\obsidian\obsidian.json` on Windows), the vault with `.obsidian/plugins/oh-my-marginalia/` (ask if several or none), root from `data.json` (`root`, default `Marginalia`; `"."`, `"/"` or empty = the vault folder itself), template folder from `.obsidian/templates.json` (default `_templates`).

Before writing, tell the user the vault path and how many notes per folder you will go through, and wait for their OK.

## 2. Gather context

- Existing tags: every `ai_tags` and `my_tags` value under `<root>/` (a grep over frontmatter). This is the tag vocabulary to reuse.
- Entity notes: `<root>/Entities/<Group>/*.md` — file name, `aliases`, `ai_tags`. An entity matches a subject when its file name or one of its aliases equals it, ignoring case.
- Note titles: file names under `<root>/`, excluding `Entities/`, `_` folders and templates.
- Read the body of each target note; that is what you analyze. With many notes, work folder by folder (or hand folders to subagents, giving each the tag vocabulary and entity list) so tags stay consistent across the vault.

## 3. AI tags of each note

Re-tag every target note except entity notes (those are handled in step 4):

- **ai_tags**: 3–5 topics about its mood, theme or subject, each written as an **English tag followed by its Korean tag** when the topic has a common Korean word (`Terminal`, `터미널`, `Version-Control`, `버전-관리`, `Indie-Game`, `인디-게임`); proper names — tools, languages, services, brands, acronyms (`Python`, `Git`, `macOS`, `CLI`, `AI`) — are the English tag alone. Spaces → `-`, no `#`, no person, channel or entity names. For a tip, one tag is the tool, technology or subject it is about (`Redis`, `Git`, `macOS`) so notes on one subject group together. Reuse names from the vocabulary exactly when they fit, and merge near-duplicates toward the most used spelling.
- Every English tag has an entity note in `<root>/Entities/<Group>/` (`Version-Control` → `Computing/Version Control.md`, Korean name in `aliases`); create missing ones as in step 4.
- Keep the note's current `ai_tags` that still fit; change only what is wrong, missing or a near-duplicate, so tags don't churn on every run.
- **my_tags** are the user's: never change them. If the note has no `my_tags` key, set `my_tags` to its current `tags` minus its current `ai_tags`.
- **tags** = `my_tags` ∪ `ai_tags` (my_tags first, no duplicates).
- Edit only these three lists in the frontmatter; keep every other property, its order and its quoting style.

## 4. Subject entity notes

A subject is a tool, language, platform, service or concept a note is clearly about (`uv`, `Python`, `macOS`, `Kernel`), or a category one of those belongs to (`Package Manager`, `OS`). Reuse an existing entity note (any group) before creating one; don't create near-duplicates (`Mac` vs `macOS`).

Path: `<root>/Entities/<Group>/<English name>.md`, `kind: <Group>`. Groups — record metadata: `People`, `Channels`, `Sites`, `Platforms` (OSes, consoles, streaming services: `macOS`, `Nintendo Switch`, `Netflix`), `Genres` (genres of works: `Action`, `Novel`, `Indie Game`); subjects: `Software` (tools, apps, services, languages: `uv`, `Python`, `Git`), `Computing` (tech concepts: `CLI`, `Package Manager`), `Economy`, `Society`, `Mind`, `Life`, `Humanities`. Pick the closest; add a group only when none fits. The name in English as the subject is usually written (`Claude Code`, `VS Code`, `Fly.io`), with `\ / : * " < > | # ^ [ ]` replaced by a space and `?` by `？`.

```markdown
---
type: entity
kind: <Group>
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
- **ai_tags**: 1–3 categories the subject belongs to. Each category is written as the English entity name with spaces → `-` (`Package-Manager`), followed by its Korean tag (`패키지-매니저`) when the category has a Korean alias. Use hyphens, never underscores or spaces. `tags` = `ai_tags`; `my_tags` stays `[]` (no `미확인` on entity notes). Top-level categories (`OS`, `Cloud`, `AI`) may have none: `tags: []`, `ai_tags: []`.
- Every English tag must have its own entity note — create the category note too.
- **Related**: one link per English tag (`Package-Manager` → `[[Package Manager]]`); omit the section when there are no tags.
- Existing entity notes: fix only what's missing or broken (a tag without an entity note, a missing Related link). Keep their aliases and tags, and leave anything the user wrote.

## 5. Related section of each note

Rebuild `## Related` in each target note:

1. Links to its subjects (entity notes): what the note is about, most specific first (`[[uv]]`, `[[Python]]`). Don't link categories already reachable through a more specific subject (no `[[Package Manager]]` when `[[uv]]` is there).
2. Then up to 5 other notes that are clearly related (same tool, same problem, same book or author).

- Keep links that are already there and still resolve — the user may have added them. Drop links to notes that no longer exist.
- Use the exact note file name in `[[…]]`; never link a note to itself.
- If the note has no `## Related`, put it where the template has `{{related}}` (`<template folder>/<type>_template.md`); otherwise before the `> [!ai]- AI 요약` callout, or at the end.
- Outside the tag lists (step 3) and `## Related`, change nothing in the note: other frontmatter, memo and summary stay as they are.

## 6. Report

In a few lines: how many notes were re-tagged (and the tags merged or renamed), entity notes created (names), entity notes fixed, notes whose Related changed, and anything skipped. Don't paste notes back.

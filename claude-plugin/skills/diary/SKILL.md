---
name: diary
description: Write the user's description as an oh-my-marginalia diary entry for a day. Use when the user runs /oh-my-marginalia:diary or asks to write a diary entry ("오늘 일기 써줘").
argument-hint: "<오늘 있었던 일, 감사한 것 …>"
---

# Record a diary in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

Differences from the shared steps:

- Path `<root>/Diary/<YYYY-MM-DD>.md` — the day the user writes about (default today). If it already exists, add the new text to it (below the existing text, above `## 감사` if there is one) instead of creating a new note; show what you'll add first.
- The text is the user's own: keep their words and voice (first person), fix only obvious typos. Don't add feelings, lessons or summaries.
- Frontmatter: `type: diary`, `created: <date>`, `my_tags` (the user's tags, else `[]`), `ai_tags: []`, `ai: false` — diaries don't go to AI by default; add AI tags only if the user asks. No `미확인`.
- Body: `<template folder>/diary_template.md` if it exists (fill `{{date}}`; its frontmatter is the base, with ours applied over it). The user's text goes in the empty space before `## 감사`; things they say they're grateful for go as `- ` lines under `## 감사`.
- `## Related`: links to the notes recorded that day (`created` = the date) under `<root>/`, one `- [[<note>]]` per line.

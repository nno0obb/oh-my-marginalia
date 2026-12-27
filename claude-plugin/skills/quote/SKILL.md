---
name: quote
description: Save a sentence or passage from a book, written by the user, as an oh-my-marginalia quote note. Use when the user runs /oh-my-marginalia:quote or asks to save a sentence from a book ("이 문장 저장해줘"). For a whole file of quotes use save_quotes_from_file.
argument-hint: "<책 제목 p.쪽 문장, 그리고 메모>"
---

# Record a quote in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

Differences from the shared steps:

- From the user's words: the **book**, the **page** (`p.21`, `21쪽`, `21~22p` → `21~22`), the **quote** text (copy exactly — keep line breaks and spelling), and an optional **memo**. If the book is missing, ask. Several passages → one note each, in order.
- Book note: `<root>/Books/<book>.md` — match an existing one by file name or `title` (ignoring spaces and case). If none, create it as `/oh-my-marginalia:book` would (look up its metadata; no memo, `my_tags: ["미확인"]`).
- Path `<root>/Quotes/<book> - @<NNN>.md`: `NNN` zero-padded to 3 digits, after the highest existing `<book> - @NNN`. Skip a passage already saved for that book (compare ignoring whitespace) and say so.
- Frontmatter: `type: "quote"`, `book: "[[<book>]]"`, `page` (omit if unknown), `created`, `consumed`, `updated` (today, or the date the user gives for `consumed`), `tags` and `my_tags` (the user's tags, else `[]`). No AI tags, no `미확인`, no AI summary.
- Body: `<template folder>/quote_template.md` if it exists — `{{quote}}` (every line prefixed with `> `), `{{source}}` (`[[<book>]], p.<page>`, or `[[<book>]]` without a page), `{{book}}`, `{{page}}`, `{{memo}}`, `{{date}}`, `{{related}}` empty — else:

```markdown
> <quote>

— [[<book>]], p.<page>

<memo>
```

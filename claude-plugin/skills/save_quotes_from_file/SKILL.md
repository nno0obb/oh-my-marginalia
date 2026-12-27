---
name: save_quotes_from_file
description: Read a file of sentences copied from a book (one passage per block, with page numbers) and save each passage as an oh-my-marginalia quote note in the user's Obsidian vault, creating the book note if needed. Use when the user asks to import, save or turn a file of book quotes into marginalia notes ("이 파일 문장 노트로 만들어줘", "문장 파일 가져와줘", "save quotes from file").
argument-hint: "<file path> [book title]"
---

# Save quotes from a file to oh-my-marginalia

Turn a file of passages from **one book** into **quote** notes, one note per passage, in the same format the oh-my-marginalia Obsidian plugin writes. Obsidian does not need to be running.

Arguments: `$ARGUMENTS` — the file path, optionally followed by the book title. A bare file name is looked up in `<vault>/_inbox/` (where files waiting to become notes are kept). If there is no path, list the files in `_inbox/` and ask which one.

## 1. Find the vault

1. Read Obsidian's vault list: `~/Library/Application Support/obsidian/obsidian.json` (macOS), `~/.config/obsidian/obsidian.json` (Linux) or `%APPDATA%\obsidian\obsidian.json` (Windows). `vaults.*.path` are the vault folders.
2. The vault is the one with `.obsidian/plugins/oh-my-marginalia/`. If several have it, or none, ask the user which vault to use.
3. Root folder: `root` in `<vault>/.obsidian/plugins/oh-my-marginalia/data.json`, default `Marginalia`. `"."`, `"/"` or empty means the vault folder itself.
4. Template folder: `folder` in `<vault>/.obsidian/templates.json`, default `_templates`. Folders whose name starts with `_` (`_templates`, `_inbox`, …) are backstage — not published, never notes: don't read them as notes or write notes into them.

## 2. Read the file

Split the file into passages. Typical layouts:

- Each passage in a fenced code block (```` ``` ````), or separated by blank lines or `---`.
- A page marker on its own line, usually last: `- 21p`, `21p`, `p.21`, `p. 21`, `(21)`, `21쪽`, `- 21~22p`. It is not part of the quote. Ranges keep their form: `21~22`.
- Any other line inside the passage (after the quote, marked like `memo:`, `메모:`, `//` or `→`) is the user's memo, not the quote.

If the layout is unclear, show how you would split the first two passages and ask before going on.

- **Quote text**: copy it exactly — keep line breaks, spelling and punctuation, even obvious typos. If you notice typos, list them in the report so the user can fix them; never fix them yourself.
- **Book**: the title given in the arguments; otherwise a title line at the top of the file (`# 단 한 번의 삶`); otherwise the file name without extension. Match it against existing book notes in `<vault>/<root>/Books/` (file name or `title`, ignoring spaces and case); if unsure, ask.

## 3. Check before writing

- Existing quotes of the book: `<vault>/<root>/Quotes/<book> - @NNN.md`. Skip passages whose text is already saved there (compare ignoring whitespace) and count them as duplicates.
- Tell the user: the book, how many passages were found, how many are new, how many are duplicates, and the folder `<vault>/<root>/Quotes/`. Wait for their OK before writing.

## 4. Write the notes

**Book note** — `<vault>/<root>/Books/<book>.md`. If it doesn't exist, create a minimal one:

```markdown
---
type: "book"
title: "<book>"
created: "<today YYYY-MM-DD>"
updated: "<today YYYY-MM-DD>"
my_tags: []
ai_tags: []
wish: false
---
```

followed by the body of `<template folder>/book_template.md` with every `{{…}}` emptied, or `## Memo` if there is no template.

**Quote notes** — `<vault>/<root>/Quotes/<book> - @<NNN>.md`:

- `<book>`: the book note's file name. `NNN`: zero-padded to 3 digits (`단 한 번의 삶 - @001`), continuing after the highest existing `<book> - @NNN`, in the order the passages appear in the file.
- File-name characters: `?` → `？`; `\ / : * " < > | # ^ [ ]` → a space; spaces collapsed.

```markdown
---
type: "quote"
book: "[[<book>]]"
page: "<page, omit if unknown>"
created: "<today YYYY-MM-DD>"
updated: "<today YYYY-MM-DD>"
tags: []
my_tags: []
---

> <quote, every line prefixed with "> ">

— [[<book>]], p.<page>

<memo, if any>
```

- Without a page: `— [[<book>]]`.
- If `<template folder>/quote_template.md` exists, use its body instead: fill `{{quote}}` (the `> ` lines), `{{source}}` (`[[<book>]], p.<page>`), `{{book}}`, `{{page}}`, `{{memo}}`, `{{date}}` (today), `{{related}}` = empty; leave unknown `{{…}}` as is. Add its extra frontmatter properties after ours (ours win; its `tags` become `my_tags` and `tags`).
- No AI tags and no AI summary on quotes.
- Collapse runs of 3+ blank lines to one blank line; end each file with a single newline.
- Write with a script (one pass over the passages) rather than one tool call per note when there are many.

## 5. Report

In a few lines: the book (and whether its note was created), how many quote notes were written (`@NNN`–`@NNN`), duplicates skipped, passages without a page, and any typos noticed. Don't paste the notes back.

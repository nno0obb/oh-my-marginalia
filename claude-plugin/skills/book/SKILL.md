---
name: book
description: Make an oh-my-marginalia book note (also comics, manga, webtoons) from the user's description. Use when the user runs /oh-my-marginalia:book or asks to record a book ("이 책 기록해줘").
argument-hint: "<책 제목 (저자), 그리고 느낀 점>"
---

# Record a book in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Books/`, `type: "book"`.
- Fields: `publisher`, `published` (`YYYY-MM-DD`), `isbn` (ISBN-13). `url` = the book's page (Kakao/Daum 책 or a bookstore); `cover` = the book cover. For a book with several Korean editions, ask which one if the user's words don't say.
- Entities: `authors`, `translators` (People).
- Sentences from the book go to `/oh-my-marginalia:quote`, not into the memo; if the user included some, offer to save them as quotes.

---
name: tip
description: Make an oh-my-marginalia tip note (a how-to, fix, command, setting, life hack or advice) from what the user writes. Use when the user runs /oh-my-marginalia:tip or asks to save a tip ("이거 팁으로 남겨줘").
argument-hint: "<팁 내용, 예: Redis 비밀번호 변경은 CONFIG SET requirepass ...>"
---

# Record a tip in oh-my-marginalia

The user's description: `$ARGUMENTS` — if empty, ask what to record.

Read `../../shared/record-notes.md` (relative to this skill's base directory) and follow it, with what follows for this type.

- Folder `Tips/`, `type: "tip"`, no `consumed`. A tip about the current Claude session goes to `/oh-my-marginalia:save_claude_session` instead.
- `title`: a short Korean title naming the subject and the task (`Redis 비밀번호 변경`).
- `{{memo}}`: the tip itself, organized to re-read later — the steps, exact commands (code blocks), settings and caveats the user wrote, in order. Only what the user wrote; don't pad it with generic advice. `url` only if the user gave a source page.
- `ai_tags`: one of them is the tool, technology or subject the tip is about (`Redis`, `Git`, `macOS`, `Cooking`, `요리`).
- `{{summary}}`: 3–5 one-line key points as `> [!ai]- AI 요약` followed by `> - <point>` lines.
- `{{related}}`: first a link to each tech stack the tip uses — entity notes in `<root>/Entities/<Group>/` (usually `Software/`, `Computing/` or `Platforms/`; English file name, Korean name in `aliases`); reuse one (file name or alias) or create it (`type: entity`, `kind: <Group>`, `aliases`, `my_tags: []`). Then related notes.

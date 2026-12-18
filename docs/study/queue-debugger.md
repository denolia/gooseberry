# Study queue debugger

> **Proposed** · 18 December 2026 · [Documentation](../README.md)

**Inspect queue (shows answers)** would explain why an exercise is on screen
and what could come next. It would show only exercises loaded in this tab.
Because source words can reveal answers, it would start closed. Proposed access
is limited to signed-in users in development and admins in production,
each viewing their own session.

## Example at 10:12

| Position | Word  | Exercise    | Why it is available                  |
| -------- | ----- | ----------- | ------------------------------------ |
| Now      | kirja | Recognition | Review due yesterday                 |
| Next     | talo  | Recognition | Learning step due at 10:10           |
| 3        | talo  | Production  | New exercise unlocked by recognition |

Choosing **Ok** for _talo_ at 10:00 unlocked production and scheduled another
recognition step. That's why _talo_ appears twice.

## What the panel would show

- The current selection, filter, loaded count and exercise order. Each row
  would show the set, exercise state and due time or introduction rule.
- Changes after an answer, a refill or [Undo](undo.md), including which
  interrupted prompts take priority. Inspecting rows would leave progress,
  typed answers and the [study order](order.md) unchanged.
- When empty, whether more cards are loading or the session has ended, the next
  known availability and any daily limits. The panel could explain a loaded
  card's position, but couldn't tell why a particular absent card was skipped.

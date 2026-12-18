# Study queue debugger

> **Active** · [Documentation](../README.md)

In development, use the numbered-list button at the bottom left, just above
the study controls, to open or close the queue. It also works on the completion
screen. The queue starts closed because the source word can reveal the answer.
The debugger is unavailable in production, including for admins.

Row **1** highlights the current exercise. Row **2** shows what comes next.
The count includes only exercises already loaded in this tab. The order can
change after an answer, a refill or [Undo](undo.md).

## Example at 10:12

| Position | Word  | Exercise    | Why it is available                  |
| -------- | ----- | ----------- | ------------------------------------ |
| 1        | kirja | Recognition | Review due yesterday                 |
| 2        | talo  | Recognition | Learning step due at 10:10           |
| 3        | talo  | Production  | New exercise unlocked by recognition |

Choosing **Ok** for _talo_ at 10:00 unlocked production and scheduled another
recognition step. That's why _talo_ appears twice.

## Reading the queue

- Scheduled exercises show their due time in the study time zone. New
  exercises show which earlier exercises unlock them.
- Expand a row to check its direction, [position and same-day repeat rules](order.md),
  review times and IDs. **Undo priority** marks prompts resumed after Undo.
- When available, the footer shows the next return and counts from the last
  queue request. These counts cannot explain why a specific absent card was skipped.

The panel loads on demand and reads the [reviewer's](../../src/components/review/ReviewSession.tsx)
existing queue. Inspecting a row makes no study requests, records no exposure
and leaves your typed answer and progress untouched.

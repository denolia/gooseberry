# Study order and daily limits

> **Active** · [Documentation](../README.md)

## Choose what to study

In **Study Sets**, start a [review session](sessions.md) for one set, use
**Custom study** to choose up to 100 sets, or choose **Study all** across
language pairs. **Repeat all** and **Repeat due only** skip new exercises.
Searching the library doesn't narrow **Study all**.

## What comes next

1. **Due exercises** come first across all selected sets, earliest due first.
   Learning, Review and Relearning share this order.
2. **New exercises** follow. Within a set, Gooseberry orders them by exercise
   type, then by note position. Across sets it takes the first eligible exercise
   from each set, then the second from each, and so on.

The current prompt stays in place when new cards load. Newly due exercises move
ahead of waiting introductions. [Undo](undo.md) gives interrupted prompts
priority when they resume.

## Unlocking new exercises

A new note starts with recognition. Saving that answer unlocks production.
Once both directions have saved progress, typing, word forms and example recall
unlock together wherever [the content allows](cards.md). They appear in that
order, but forms and examples don't require a typing grade. These introductions
can all happen on the same day.

[Imported progress](../vocabulary/anki-import.md) can satisfy these requirements.
An already studied exercise keeps its own schedule even if an earlier direction
is still New.

## Why a word can repeat in one session

Showing **any** prompt marks its note as seen, even if you leave without rating
it. Loading cards in advance has no effect. The next exercise's state determines
whether it has to wait.

| Next exercise on a note already seen today                | When it can appear                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| Recognition, production or typing in Review or Relearning | Once due and past the [next 2 am reset](progress.md#the-study-day) |
| Any exercise in New or Learning                           | As soon as eligible                                                |
| Word forms or example recall in any state                 | As soon as eligible                                                |

Choose **Ok** on a new recognition card at noon. You can learn production at
12:01 and see recognition again at 12:10 with the **Learning** label. If you
choose **Again** on a recognition card in **Review**, it moves to **Relearning**.
Its short interval can expire today, but the card waits until the next study day.

If recognition, production and typing are all due for review, the earliest
one appears first. Ties favor them in that order. Showing one defers the
others without changing their scheduled due times. The library's ready count
can therefore exceed what you eventually see. Separately saved copies of a word
count as separate notes.

## New words per day per set

**Profile** defaults to 20 new words per set each study day. You can choose
0–1,000. Two fresh sets at the default can introduce 40 words. Unused slots
expire at the reset.

- Each note uses one slot when its first answer is saved. Simply viewing it
  uses none. Notes without usable recognition don't take up slots.
- Due exercises and unlocked exercises on started notes remain available even
  at zero. Notes with imported study progress already count as started.

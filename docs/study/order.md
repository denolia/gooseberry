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
2. **New exercises** come in groups of up to three words. When you select
   several sets, each set contributes one word in turn, in note order.

The current prompt stays in place when new cards load. Newly due exercises move
ahead of waiting introductions. [Undo](undo.md) gives interrupted prompts
priority when they resume.

## Groups of three

For three words, practice recognition for all three, then production for all
three, then typing, word forms and example recall in the same word order.
Gooseberry skips [missing or inapplicable exercises](cards.md). A shorter word
keeps its place in the group until the other words are finished.

Each exercise has its own schedule. You can continue with the other exercises
if one is paused or if an earlier answer is still saving. A scheduled repetition
can interrupt the group. You don't need to wait for repetitions to finish it.

The default allowance of 20 words in one set gives six groups of three and a
final pair. Reopening the same selection resumes the first unfinished group.
New exercises on words started before today, including words with
[imported progress](../vocabulary/anki-import.md), follow in separate groups
without using today's allowance.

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
- Due exercises and new exercises on started notes remain available even
  at zero. Notes with imported study progress already count as started.

# Review sessions

> **Active** · [Documentation](../README.md)

## Reveal and rate an answer

The header shows the current set and language direction. Check the exercise type
and its state above the prompt. The controls stay at the bottom while you scroll.
Use **Show answer** (Space or Enter), or type your answer and press Enter to
**Check answer**. Press **P** outside the text field to play pronunciation when
available.

The comparison highlights typing differences. You choose the rating. Each
button previews the next interval for this exercise. Change the review buttons
in **Profile**.

| Card or mode       | Rating shortcuts                                                |
| ------------------ | --------------------------------------------------------------- |
| New in either mode | Space for **Ok** (Good)                                         |
| Simple             | 1 for **No** (Again), 2 for **Yes** (Good)                      |
| Full               | 1 for **Again**, 2 for **Hard**, 3 for **Good**, 4 for **Easy** |

Gooseberry uses FSRS to schedule each exercise independently. It targets 90%
retention, with learning steps of 1 and 10 minutes and a 10-minute relearning
step. [Study order](order.md) explains when an exercise can appear later than
its preview.

## How answers are saved

You can start the next loaded exercise immediately. Progress updates while the
previous answer saves, then adjusts to the confirmed totals. New exercises
unlock only once their prerequisites are saved. If the queue is empty, the
reviewer checks for newly unlocked exercises before finishing.

After three automatic retries, a failed save removes its provisional credit
and offers two choices.

- **Retry** sends the same answer again. A lost confirmation can be recovered
  without counting the answer twice.
- **Ignore** stops retries and skips that exercise for the rest of the session.
  A save that already reached the server still counts. Use [Undo](undo.md)
  to reverse an answer.

Seeing the note and saving the grade are separate. A confirmed display can
defer another review even when the grade fails. A prompt already loaded on
another device may still appear there.

## Ending a session

The completion screen explains what is waiting, such as a future review, a
daily limit or a repeat deferred until tomorrow. Automatic queue checks stop
there. Start another session to pick up newly due cards.

**End session** returns to Study Sets immediately. Pending saves can be lost
on close or reload. The browser keeps no list of unsent answers to resume
later. Resolve any failed saves before leaving.

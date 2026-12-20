# Undo during study

> **Active** · [Documentation](../README.md)

Use **Undo** in the bottom controls to take back the most recent rating,
including **Ok** on a new card. You can step back through the entire open
session, one answer at a time, even across sets or the [2 am reset](progress.md#the-study-day).

- **Ctrl+Z** or **Cmd+Z** works outside editable fields, including during
  loading. Inside a text field the shortcut undoes typing.
- The previous exercise returns with the answer revealed and your submitted
  text restored. Rate it again to correct it. An interrupted exercise keeps
  its draft and resumes ahead of ordinary waiting cards when eligible.
- The completion screen keeps **Undo** beside **Back to sets**. Leaving,
  reloading, or changing the study selection or filter clears undo history.

## What changes

Undo restores the previous schedule, including any imported progress. It also
recalculates the new-word allowance, leaves and streaks. Other exercises on the same
note keep their own schedules.

The note still counts as seen today. You can correct the restored answer
without making other deferred reviews available. Revealing an answer, typing
and listening are separate from rating and add no undo steps.

Editing a card adds no undo step. If you edit a note and then undo its last
rating, the exercise uses the saved wording. If the edit disabled the exercise,
Undo reverses the rating and study continues with the next available exercise.

Moving a note keeps its review history. If the destination is outside the
selected sets, Undo skips that note's ratings for the rest of the session.
Removing a note also removes its ratings from Undo. You can still undo ratings
for other notes.

## If a save is still pending

Undo works before a save finishes. A late save or duplicate retry cannot bring
the cancelled answer back. Grading pauses until the reversal is confirmed.
If the response is lost, choose **Retry undo** to check the same operation.

A later answer on the same note, including one from another session, can
prevent the reversal. A conflict leaves progress intact. If the exercise
changed and can no longer resume after a successful reversal, study continues
with the next exercise.

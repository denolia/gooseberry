# Manual feature checks

> **Active** · [Documentation](../README.md)

Use test accounts and disposable sets for checks that change access or delete
content. Pick the scenarios relevant to the feature you changed.

## Study

- **Example selection.** Save a phrase with standard and colloquial wording.
  Reveal the [example](../study/cards.md#choose-an-example) and check that
  both versions share one translation. Select **No example**, reload, then
  select another pair. Recall should resume with its earlier history.
- **Slow saves.** Rate a card on a slow connection. You should be able to
  answer the next loaded card immediately. Retry a lost response at 19/20
  completions. [Stats](../study/progress.md) should show one new leaf after
  refreshing, with no duplicate credit.
- **Undo and typing.** Start typing on the next prompt. Ctrl+Z or Cmd+Z
  should edit the input. Move focus out of the field and [undo](../study/undo.md)
  the previous rating. Correct it and check that the interrupted draft returns.
  At completion, check that Undo still works. Reloading should clear undo history.
- **Day boundary.** Undo the only answer from the previous day after 2 am in
  the same session. Check that the old day loses its credit and the corrected
  answer counts today. Undoing a pending save should also survive a late reply.

## Reader

- **Recover a draft.** Interrupt a save, then retry. Check for one entry in
  [History](../reader/history.md). Rename it, edit its text and search for
  words beyond the preview. Reopen it on another device to check the title
  and languages. A different account should have its own history.
- **Switch texts.** Cancel a switch with unsaved edits and check the draft.
  Confirm a switch during playback and check that audio and selection clear.
  On a narrow screen, check that the last line stays above the player.
- **Practice a sentence.** Select part of a long sentence. **Listen** should
  start with that sentence and continue. **Repeat** should stop at its end.
  Changing speed while paused should preserve the highlight and position.

## Accounts and exports

- **Premium request.** With email notifications disabled in a test environment,
  submit one request. Confirm that a second request is blocked and the first
  is visible in [Admin](../accounts/admin-and-quotas.md). Decline it, request
  again and approve. Only approval should grant access.
- **Deck audio.** Try [exporting](../vocabulary/anki-export.md) a small set
  as a Free user. CSV and text-only APKG should work. After a Premium grant,
  include pronunciation, open the deck in Anki and play the source audio.

For language changes, see the [localization checks](localization.md#quick-checks).

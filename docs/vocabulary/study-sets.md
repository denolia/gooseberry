# Saving and managing study sets

> **Active** · [Documentation](../README.md)

A set holds notes for one source and target language pair. A single word can
produce up to five [study exercises](../study/cards.md), so the number of
exercises ready to study can differ from the number of words.

## Save a translation

Choose **Save card** on a result in Translation or [Reader](../reader/translation-and-playback.md).
The browser remembers the last set you used for this account and language pair.
Use the picker to change it. If no compatible set exists, create one when saving.

- Saving identical content to the same set reuses the saved note and its
  example choice. The action changes to **Edit** after saving.
- To add several translations, open the destination in **Study Sets** and choose
  **Add from history**. The language pair must match. Adding the same history
  entry again skips it.
- To start from an Anki deck, use [Import Anki deck](anki-import.md).

## Edit, move or remove a note

Search a set by word, translation or tag. **Edit card** lets you change the
content type, wording, forms, examples, notes and tags. If someone saved a change
elsewhere, your draft stays open. **Discard edits and reload** replaces it with
the saved version.

**Move to another set** appends the note to a set with the same language pair.
Its review history, schedule, example choice and Anki export identity move with
it. A conflict with the same imported note in the destination stops the move.

Removing a note or deleting its set removes the associated exercises and
reviews. [Earned activity](../study/progress.md) stays on your account.

## Fill missing fields

Choose **Generate missing content** and select the empty fields you want help
with. Gooseberry uses the existing note and available import context. It may
leave a field blank if the meaning is unclear.

Review the proposal, edit it and accept only the values you want. Saving fills
requested fields that are still empty and preserves other edits and your example
choice. Importing or studying a note never starts generation. See
[AI usage limits](../accounts/admin-and-quotas.md#missing-content-limits).

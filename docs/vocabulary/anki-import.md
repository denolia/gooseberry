# Import an Anki deck

> **Active** · [Documentation](../README.md)

In **Study Sets**, choose **Import Anki deck** and select a local `.apkg`.
On narrow screens, look in the **…** menu. Gooseberry reads the package in
your browser. The archive and media stay on your device. Import sends selected
text records, review data and package metadata to your account. It makes no
AI calls.

## Preview the notes

1. Choose decks and the language pair. Selecting a deck includes its subdecks.
   If several cards share a note, the note is imported once.
2. Choose a new set or one with the same language pair.
3. Check each note type's field mapping and preview. You can combine fields
   with a separator. Map forms, usage notes and example pairs as needed.
   The preview lists missing content, excluded note types and omitted media.
   You can download an issues report.

Imported notes start as words. Tags and incomplete examples remain editable.
The first complete example is selected for study. Use [Edit card](study-sets.md)
to change the kind or complete missing fields. Exercises wait until their
prompts and answers are available.

## Keep Anki learning progress

This option is on by default. Check each template against **what it asks you
to do**. For example, a prompt asking for a typed answer belongs to **Type
the source**. Mapping it to **Production** would assign progress to the wrong
exercise. Each exercise can receive progress from only one template.

Confirm the time zone you studied in. It starts with the browser's zone and
affects how Anki review days convert to local dates. Timed learning steps
keep their original timestamps.

- Matched exercises keep supported learning states, due dates, intervals,
  review and lapse counts. Gooseberry uses Anki's FSRS memory when available
  or estimates it from interval and ease. Future ratings use
  [Gooseberry's scheduler](../study/sessions.md).
- Suspension and unexpired burial carry over. Gooseberry has no control to
  unsuspend imported cards. Turn progress off before import to start fresh.
- Unmatched, unsupported or additional exercises start new. Original review
  logs and presets remain private source data and earn no study credit.

## Resume, reimport or undo

- **Resume** with the same file after pausing or reloading. Confirmed batches
  stay private until the final save publishes the notes together. Cancel an
  abandoned import to remove its staged data.
- **Reimport** into the same set to add new notes. Matching notes keep local
  edits and progress, even if progress import is off. Reimport can restore
  Anki progress to untouched exercises. A new destination creates another copy.
- **Undo this import** removes the notes added by that import and their
  reviews. Existing notes, later additions and notes moved elsewhere survive.
  A set created by the import disappears only if empty. Cancelling or undoing
  removes the import's stored source records.

## Limits

The browser accepts up to 100 MiB per archive, 32 MiB for its database and
16 MiB of extracted text. Uploads use batches under 3 MiB. The server limits
staged data to 64 MiB per import and estimates a 3 MiB limit for the resulting
set, including existing content. A smaller deck or new destination can help.

HTML becomes plain text. Media, scripts, custom template behavior, cloze and
image-occlusion notes, collection backups and AnkiWeb sync are unsupported.
[Exporting again](anki-export.md) creates a Gooseberry deck.

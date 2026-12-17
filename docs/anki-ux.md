# Vocabulary capture and library

## Saving and editing

The translation result has one **Save card** action. It uses the last compatible set saved by this account/language pair in the browser. Without a compatible set, it opens set creation. After saving, the action becomes **Edit**, which opens destination controls and the shared inline card editor.

The editor keeps examples paired with their translations and preserves unmatched text. For words and phrases, the first complete pair is the default for study. The learner can select a different pair or choose **No example** to pause example recall.

Direct saves validate content and the destination language pair on the server. They recognize an exact existing entry; this content-based duplicate check is sequential rather than a concurrency uniqueness guarantee. History-based saves use the recorded language pair. Old browser history without language metadata requires a new translation before saving.

## Sets and study

The set library supports search, creation, renaming, editing, deletion, history-based additions, APKG import and export. Each saved entry is one note. Words support up to five independently scheduled exercises, phrases up to four and sentences up to two. Counts distinguish notes from available and due exercises. Missing fields hide dependent exercises while retaining their identities and histories.

Study shows due exercises first, earliest due across all selected sets. Each set ranks New exercises by type, then by note position. Saving recognition unlocks production. Saving both unlocks typing, word forms and example recall together where available. Typed comparison gives feedback and the learner rates recall. See [study order and same-session repeats](study-order.md).

## Import and enrichment

**Import Anki deck** opens local package inspection, deck selection, language confirmation, field mapping and prompt/answer previews. Import is text-only. **Keep Anki learning progress** defaults on: the learner checks source-template matches and an editable study timezone, initially taken from the browser. Matching exercises keep converted schedules; additional modes start new. Suspension and unexpired burial are respected, while future ratings use Gooseberry's scheduler.

Missing imported fields remain editable. Same-set reimport preserves content edits and existing Gooseberry progress, and can recover source progress for untouched exercises. Undo removes only notes created by that import. See [Anki import](anki-import.md).

A word's actions include **Generate missing content** when fields are empty. The learner chooses fields, requests a proposal, edits it and saves selected values. Existing fields are preserved, content revisions protect concurrent edits, and AI-origin content is labeled. Opening, importing or studying a note never automatically triggers enrichment.

## Export

APKG export uses the Gooseberry vocabulary note type and applicable sibling templates, with stable note identities. Imported markup is escaped as text. Notes with no usable exercise require completion before APKG export; CSV retains incomplete rows and explicitly declares plain-text fields. User-requested synthetic pronunciation is separate from omitted Anki media.

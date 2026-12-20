# Study cards for words, phrases and sentences

> **Outdated** · [Archive](../README.md)
>
> This rollout log mixes completed work and proposals. See [study cards](../../study/cards.md) and [current migration instructions](../../maintenance/migrations.md) before deploying.

**Last updated 20 December 2026 · Step 6 complete · Release checks in progress**

## Resume here

**Next task** — Apply [migration 0019](#recover-joined-examples-after-0018) to recover the examples found in the production preview. The next feature task is [7.2](#7-anki-export), the Anki deck templates.

**Blockers** — Verify publishing access before changing the live database. The read-only preview and a rehearsal on temporary copies succeeded. A restorable backup and production verification remain open.

| Step | Status | Depends on | Finish when |
| --- | --- | --- | --- |
| [1. Note model](#1-note-model) | Done | — | One validated format covers all three kinds and example choices. |
| [2. Migration](#2-migration) | Done locally | 1 | Existing content converts safely in an isolated database. |
| [3. Storage and exercises](#3-storage-and-exercises) | Done | 1–2 | Saves, imports, queues and counts enforce the same rules. |
| [4. Capture and editing](#4-capture-and-editing) | Done | 3 | Translate, Reader and the library save the same content. |
| [5. Study display](#5-study-display) | Done | 3 | Each exercise shows the right content and details. |
| [6. Editing during study](#6-editing-during-study) | Done | 4–5 | Edits take effect immediately without losing progress or Undo. |
| [7. Anki export](#7-anki-export) | Planned | 3 | Both formats respect the selection and exercise rules. |
| [8. Release checks](#8-release-checks) | In progress | 1–5 for this release | Checks pass and the migration and rollback have been rehearsed. |
| [9. Live rollout](#9-live-rollout) | Planned | 8 | Data and study behavior are verified after the switch. |

### How to keep this plan current

- Start at **Next task**. Mark the step **In progress** and check off individual tasks as they land. Mark it **Done** only when its checks pass. If blocked, record what would unblock it.
- At the end of each session, update the date, status, next task and blockers above. Add one row to the [work log](#work-log) with the actual result, checks run and any unfinished work.
- When a decision changes, update the relevant rule and checklist together. Record the reason in the log so the next session has one current answer.

## Study rules

A **note** is the saved word, phrase or sentence. An **exercise** has its own schedule and review history. Edits change the note in place. Keep the existing exercise identities and schedules, even when an exercise becomes unavailable.

| Note | Exercises | Visible after reveal |
| --- | --- | --- |
| Sentence | Exactly two, source → target and target → source | Source and translation |
| Phrase | Both directions, typing and optional example recall | Phrase, translation and optional example |
| Word | Both directions, typing, forms when available and optional example recall | Word, translation, available forms and optional example |

- Show only the prompt until reveal. Sentence cards never show examples or grammar. Phrases never show grammar or forms. These limits include **More details**.
- Keep every example in the translation result and editor. Three or more work the same way as two. For a new word or phrase, default to the first complete example. A complete example has a nonblank source and translation.
- Words and phrases share **Use for study**, with one radio choice per complete example plus **No example**. Hide the selector for sentences. **No example** hides the example and pauses only example recall. Keep that choice through editing, enrichment and reloads. Selecting an example again resumes its previous exercise and schedule.
- Preserve the selection when other examples move or disappear. If the selected example is deleted or becomes incomplete, preview the first remaining complete example before saving. If none remain, select **No example**. Keep partial text editable.
- In **Example recall**, prompt with the translation and reveal the source sentence and optional colloquial wording together. They share one rating. In **Word forms**, the forms are the answer. Show each piece once.

## Implementation checklist

### 1. Note model

- [x] **1.1** Define the [shared schema](../../../src/lib/vocabulary/note.ts) using the [storage table](#storage). Extend the existing example type with optional `colloquial`. Store structured data and plain text only. Keep HTML in the UI.
- [x] **1.2** Implement the selection rules once. Distinguish the default applied on creation from a saved `null`. Reject negative, out-of-range and incomplete selections. Save the list and selection together.
- [x] **1.3** Add allowed note kinds to the [template registry](../../../src/lib/review/templates.ts). Distinguish exercises allowed by kind from those currently usable with the available fields. Retain the existing introduction order and scheduling rules.
- [x] **1.4 Verify** — Cover selection, deletion, disabled examples, incomplete pairs, punctuation and the three exercise sets in [draft](../../../tests/cardDraft.test.mjs) and [template](../../../tests/studyCardTemplates.test.mjs) tests.

### 2. Migration

- [x] **2.1** Prepare ordered SQL changes in [migrations](../../../migrations) and a one-time conversion script. Add the new fields first. Keep the old fields available until conversion and validation finish. Record the exact commands for rehearsal and rollout here when they exist.
- [x] **2.2** Implement the [conversion rules](#conversion-rules). Provide a read-only preview that reports counts, uncertain kinds, ambiguous examples and invalid rows. Keep all old-format parsing inside the migration.
- [x] **2.3** Backfill missing allowed exercise identities once. Validate every converted row, enforce the new constraints and keep `example_pairs`. Retain `sample`, `sample_translation` and `word_forms` unchanged for comparison after rollout.
- [x] **2.4 Verify** — In [PGlite](../../../tests/helpers/postgres.mjs), seed a pre-migration database with edited notes, ambiguous punctuation, incomplete imports, Finnish history and reviews. Run the conversion between the SQL steps. Compare IDs, preserved text and progress with the original fixture. Also check a fresh database.

#### Migration commands

Use the runner below for 0018. A schema push can truncate the table and skips the conversion. The three retained columns stay in the Drizzle schema so future schema comparisons preserve them. The application ignores these values and new notes use their empty defaults. They cannot restore changed history, comments or example pairs. Keep a separate backup.

Run `node --test tests/studyCardMigration.test.mjs` for the isolated fixtures. They apply migrations through 0017 and exercise [the 0018 runner](../../../migrations/0018_study_card_content/migrate.mjs) separately. Keep the SQL files together with the runner. Running the SQL files alone would skip data conversion.

For the step 8 rehearsal, set `STUDY_MIGRATION_DATABASE_URL` to a disposable Neon copy at 0017 in the shell. The runner ignores the application's `DATABASE_URL`. Use the same commands during step 9 only after pausing writes and backing up the target.

1. Run `node migrations/0018_study_card_content/migrate.mjs --preview`. Inspect the counts and IDs. Review uncertain kinds and ambiguous examples. Resolve invalid rows and repeat the preview.
2. Run `node migrations/0018_study_card_content/migrate.mjs --apply`. The runner checks the source again, converts in one transaction and reports the number of added exercise identities. Invalid rows block the entire change. A SQL failure rolls it back.
3. Check the counts and original progress as described in steps 8–9. After a successful commit, rollback requires the backup and matching application version. Measure peak memory as well as time on the copy because the runner indexes the original history in memory.

The default test fixture applies 0018. Migration tests start at 0017. The translated history format uses `content_kind`, a separate part of speech in `type`, ordered verb forms and `{ sample, translation, colloquial? }` examples.

#### Recover joined examples after 0018

Migration 0019 repairs words and phrases where the only stored pair still matches both retained example columns. It splits on the original formatter's semicolon and space, keeps the pairs in order and selects the first. Both lists must have the same number of nonempty entries. The runner checks sentence punctuation at each boundary. Ten unpunctuated lists were verified against their translations and are recognized by a hash of both complete strings. The preview reports IDs for candidates it skips.

With `STUDY_MIGRATION_DATABASE_URL` set to the target database, run:

```sh
node migrations/0019_split_study_examples/migrate.mjs --preview
node migrations/0019_split_study_examples/migrate.mjs --apply
node migrations/0019_split_study_examples/migrate.mjs --preview
```

The apply step locks the candidate notes and updates their examples, selection, content revision and edit timestamp in one transaction. A second preview should report zero cards to repair. Existing exercises, reviews and schedules retain their identities. The current study view reads the repaired notes on reload.

### 3. Storage and exercises

- [x] **3.1** Update [Drizzle](../../../src/db/schema.ts), the [items API](../../../src/app/api/word-sets/[id]/items/route.ts) and [note repository](../../../src/db/wordSetRepo.ts). Validate ownership and language pairs, normalizing names to codes. Require `contentRevision` on edits. Return the saved note and revision on create, duplicate and update. Preserve unchanged field origins.
- [x] **3.2** Find direct-save duplicates within the owned set in PostgreSQL. Compare editable text, kind and JSONB values including colloquial wording. Ignore the selection index when matching and return the existing choice. Keep the history ID check for bulk adds. Start appends at `COALESCE(MAX(position), -1) + 1` so neither path loads the whole set.
- [x] **3.3** Use the shared format for [import mapping](../../../src/lib/anki/import/mapping.ts), [import commit](../../../src/db/ankiImportRepo.ts) and [enrichment](../../../src/db/enrichmentRepo.ts). Retain unmatched text. Fill only the requested missing fields after review. Keep unrelated partial examples separate and respect **No example**.
- [x] **3.4** Create allowed exercises atomically on insert or kind change, reusing existing IDs. Apply the same rules to [SQL eligibility](../../../src/db/studyCardRepo.ts), [statistics](../../../src/db/reviewStatsRepo.ts), [queues and grading](../../../src/db/reviewRepo.ts). Remove `ensureStudyCards` from reads after the backfill. Keep FSRS projection repair.
- [x] **3.5 Verify** — A new sentence has two identities. A migrated sentence with five retains all history and only two are counted and served. Repeated reads create none. Verify kind changes, duplicate saves, changed colloquial text and stale revisions in isolated database tests.

### 4. Capture and editing

- [x] **4.1** Update the [translation schema](../../../src/app/utils/translationSchema.ts) and [prompt](../../../src/app/api/translate/getTranslationPrompt.ts) to request an explicit kind and generate the final example fields directly. For Finnish use `sample` for standard wording and `colloquial` for spoken wording. Request phrase examples only when useful.
- [x] **4.2** Use one translation-to-note function for [Translate](../../../src/components/anki/TranslationCard.tsx), [Reader](../../../src/components/analyzer/TextAnalyzer.tsx) and bulk saves. Pass validated examples unchanged through the [stream and history](../../../src/app/api/translate/route.ts) and [translation display](../../../src/components/ui/StructuredResponseDisplay.tsx). Remove Finnish flattening, field renaming and competing [draft serializers](../../../src/app/utils/cardDraft.ts). Keep [Anki formatting](../../../src/app/utils/ankiMapper.ts) at export.
- [x] **4.3a** Extend [CardEditor](../../../src/components/anki/CardEditor.tsx) with kind correction, selection and optional colloquial text. Enable Save for selection-only edits.
- [x] **4.3b** Share the [library save flow](../../../src/components/anki/WordSetManager.tsx) with study. Keep the draft on conflict and offer to reload. Prompt stale clients to refresh.
- [x] **4.4 Verify** — Save the same [Finnish example](#reference-cards) through each path. Check one translation, preserved wording, and selection after reopening. For words and phrases, turn recall off and on and verify the same exercise ID, history and schedule.

### 5. Study display

- [x] **5.1** Include the selected example, applicable forms and permitted details on study cards returned by queue, activation and Undo. Omit unselected examples and editor-only fields. In the [queue response](../../../src/lib/review/routes.ts) keep `cards`, timing, scope and filter metadata. Remove the duplicate `card` copy of `cards[0]`. Activation and Undo still return a single `card`.
- [x] **5.2** Extract the answer display from [ReviewSession](../../../src/components/review/ReviewSession.tsx). Match the [reference cards](#reference-cards). Keep audio, typed-answer feedback and the fixed rating bar. Leave scheduling and exposure in the session.
- [x] **5.3** Add native `<details>` with **More details** in `<summary>`. Render only after reveal when relevant data exists. Start closed on every exercise. Use the existing response so opening it is immediate. Follow the [layout notes](#layout-notes).
- [x] **5.4 Verify** — Update the [queue test](../../../tests/reviewRoute.test.mjs). Check each kind with short and long text. Confirm the disclosure makes no request, resets on advance and never exposes grammar or examples excluded by the study rules.

### 6. Editing during study

- [x] **6.1** Add **⋮ → Edit card**. Keep **Undo last answer** in the bottom panel. Keep End session separate, the Undo shortcut, completion-screen Undo and failed-undo retry. On Edit, fetch one owned note with its revision and open the shared editor in a dialog. Opening it before reveal lets the learner see the answer.
- [x] **6.2** Pause study shortcuts while the menu or dialog is open. Preserve text undo, restore focus and localize controls and labels in [English](../../../messages/en.json) and [Russian](../../../messages/ru.json). Cancel returns to the same prompt, typed draft and reveal state.
- [x] **6.3** On save, replace content for the visible and buffered exercises by note ID. A normal [queue merge](../../../src/lib/review/queue.ts) keeps stale copies. Ignore stale refills, refresh readiness and refill under the same scope and filter. Keep presentation ID, typed input, reveal state, pending grades and Undo history. Reset [cached audio](../../../src/components/ui/SourceAudioButton.tsx) if the headword changes.
- [x] **6.4** Let pending grades for this note settle before disabling an exercise. Drop unavailable exercises and advance without grading if the current one disappears. Undo reverses a grade only. Preserve ownership and conflict checks and return `resumable: false` if the exercise is no longer available. Never restore old note text.
- [x] **6.5 Verify** — In [session](../../../tests/reviewSession.test.mjs) and [Undo](../../../tests/studyUndo.test.mjs) tests, cover save and cancel with a draft, a late refill, switching examples, disabling active recall and Undo after editing. Editing alone must never record a grade.

### 7. Anki export

- [ ] **7.1** Share one mapping across both download routes. Export source, translation, applicable forms and the selected example. Put `sample` and optional `colloquial` on separate lines in Sample, with a single Sample Translation. Keep [CSV](../../../src/lib/anki/csvExporter.ts) columns compatible.
- [ ] **7.2** In [APKG](../../../src/lib/anki/apkgExporter.ts), suppress typing for sentences with an appended hidden sentence marker. Preserve field positions, template ordinals, GUIDs, tags and optional audio. Keep free text in Comments and hide it on default card faces.
- [ ] **7.3 Verify** — Inspect generated cards and CSV for matching selections, including **No example**. Expect two cards for a sentence, three or four for a complete phrase and five for a word with all fields and an example selected.

### 8. Release checks

- [x] **8.1** Run the test suite, `pnpm typecheck`, `pnpm translations:check`, `pnpm lint` and `pnpm build`. Record results and failures in the work log. Follow [AGENTS.md](../../../AGENTS.md) for focused behavior tests and minimal localization coverage.
- [ ] **8.2** Walk through the [reference cards](#reference-cards) on mobile and desktop, in light and dark themes. Check keyboard navigation, long answers, the fixed controls and the disclosure. Switch the selected example, reload, disable it and re-enable it.
- [ ] **8.3** Rehearse the full migration and rollback on a copy. Measure duration, report uncertain cases, and verify converted notes can be opened, edited, studied and exported. Record the commands, results and expected maintenance window. Resolve validation failures before rollout.
- [ ] **8.4** Update the [capture](../../vocabulary/study-sets.md), [review](native-review-architecture.md), [import](../../vocabulary/anki-import.md) and [Undo](../../study/undo.md) docs to describe shipped behavior.

### 9. Live rollout

Keep this separate from local implementation and rehearsal. The release uses a single changeover. The running app reads and writes only the new format.

- [ ] **9.1** Pause writes, including translation and import jobs. Take a restorable backup and retain the matching application release.
- [ ] **9.2** Run the rehearsed migration in order. Compare note counts, existing exercise IDs, export GUIDs, review events, FSRS schedules, imported progress, activity and exposure against the backup. Account for newly backfilled identities separately.
- [ ] **9.3** Deploy and smoke-test before reopening writes. If validation or smoke checks fail, restore the matching database and application release while writes remain paused. Record the outcome and update the status above.

- [ ] **9.4 Follow-up** — After verifying real notes, edits, study and exports against the retained examples, review any discrepancies. Remove the unused columns and their Drizzle declarations only in a separate migration.

## Storage

| Storage on [word_set_item](../../../src/db/schema.ts) | Responsibility |
| --- | --- |
| `content_kind` | Required value of `word`, `phrase` or `sentence`. Keep this independent of part of speech and editable tags. |
| `original`, `translation`, `tags` | Editable values. Preserve existing article handling, pronunciation and typed-answer expectations. |
| `word_details` | Required JSONB object with structured meanings, usage, register, grammar, related expressions and a forms list. A free-text form is one unlabeled entry. Use empty lists when there is no content. |
| `comments` | Free text from the learner, imports or explicitly accepted enrichment. Keep generated translation guidance in word details. |
| `example_pairs` | Reuse the existing ordered JSONB array. Extend its element type with optional `colloquial`. Use an empty array when there are no examples. |
| `study_example_index` | Zero-based position of the selected complete example. Store `null` for **No example**. Default new sentences to `null` and ignore any retained selection when studying sentences. PostgreSQL checks only the index bounds. The application validates pair completeness and determines exercise availability. |

Use one simple format for every example.

```ts
type Example = {
  sample: string
  translation: string
  colloquial?: string
}
```

An example is complete when `sample` and `translation` are both nonblank. Omit `colloquial` when empty. When present, it shares the meaning and translation of `sample`. A different sentence gets its own entry.

## Conversion rules

These rules belong only in the one-time migration. Capture the original history values before rewriting them so matching remains reproducible. Remove fallback readers, delimiter splitting, obsolete schemas and duplicate serializers from the application.

| Input | One-time conversion |
| --- | --- |
| Saved notes | Keep explicit pairs in `example_pairs`, including incomplete pairs. Populate that column from recoverable flat examples where needed. Preserve IDs, edits, tags, provenance and free text. Preserve an identifiable selection, otherwise choose the first complete example where allowed. |
| Generated content | Use the original history response to recover structure when the old generated fields match exactly. Match by owner and language pair, using the history ID when present and requiring a unique exact match otherwise. Preserve edited fields. |
| Ambiguous text | Keep unrecognized comments verbatim and free-form morphology as an unlabeled form. Preserve ambiguous joined example text and its translation in one unselected editable example. Never guess boundaries from punctuation. |
| Content kind | Use verified sentence or phrase information when available. For uncertain items, propose `word` as the editable default and report those IDs during the dry run. Apply the same default to new imports without a specified kind. |
| Translation history | Convert `translation_history.response_json` to the current schema, including verb-form lists. Rename `sample_translation` to `translation` in old examples here. For adjacent Finnish entries explicitly labeled standard and colloquial with the same translation, put the standard sentence in `sample` and the spoken sentence in `colloquial`. Otherwise keep entries separate. Keep history IDs and timestamps. |
| Pending imports | Convert staged `import_source_note.mapped_content` for jobs that can still publish notes. Leave raw source archives and imported scheduling data intact. |

## Reference cards

For a complete sentence, the entire revealed study content is the pair itself.

> **The new policy provided fresh impetus to the project.**
>
> **Новая политика дала проекту свежий толчок.**

For the word in the screenshot, the same sentence is useful as an example.

> **impetus**
>
> **толчок**
>
> Plural &nbsp; **impetuses**
>
> **The new policy provided fresh impetus to the project.**<br>
> Новая политика дала проекту свежий толчок.

The other examples remain available in **Edit card**.

For a Finnish phrase such as **mä oon**, selecting one example shows its standard and colloquial wording together, followed by the translation once.

> Standard &nbsp; **Minä olen kotona.**<br>
> Colloquial &nbsp; **Mä oon kotona.**<br>
> Я дома.

When there is no colloquial version, show the sentence and its translation without register labels.

### Layout notes

- Keep the centered prompt, accent-colored answer and existing font. Give forms a quieter label and a medium-weight value. Use a left-aligned example block up to 60ch wide, a slightly larger source sentence and a secondary, legible translation. Use spacing and weight as well as color.
- Start with 20–24 px between sections and 6–8 px between example lines. Wrap long text around the audio control. Show each example and answer once.
- Place **More details** low in the scrolling card above the fixed rating bar, with a comfortable tap target. Let space above it grow on short cards and let it follow long content naturally. For *impetus*, show alternatives such as *импульс, стимул*, usage guidance, frequency and style in labeled rows. For sentences and phrases, limit details to meaning and register. Keep free-text notes in the editor.

## Work log

Add the newest entry first. Link to a commit or test report when useful. Keep private note content and database credentials out of this log.

| Date | Step | Result and decisions | Verification or remaining work |
| --- | --- | --- | --- |
| 2026-12-20 | 6.1–6.5 | Added Edit card to the study menu and kept Undo in the bottom panel. The shared editor saves the selected example and refreshes the session. | Session tests cover typed drafts, blocked shortcuts, pending sibling grades, selection changes, disabled recall, late refills and presentation continuity. Chrome fixture checks confirmed the saved example on reveal, bottom-panel Undo and focus restoration after Save and Escape, including at a 390 px viewport. |
| 2026-12-20 | 6.4 | Undo can reverse a grade after an edit disables that exercise. Its response uses the edited note and skips resuming the disabled exercise. | Covered by the repository Undo test. |
| 2026-12-17 | 2.4 follow-up | Added migration 0019 for examples that 0018 retained as a single joined pair. | Read-only production preview found 205 repairable cards, 545 pairs and zero skipped candidates. All eight focused migration tests passed, including review preservation and repeat application. Production apply is pending. |
| 2026-12-16 | 2.3 and release checks | Deferred the three column drops to preserve the original wording during rollout. Excluded those fields from application reads. | The preview found no invalid rows. The runner took about five seconds on temporary Neon copies and preserved the original columns and exercises. Rolled back the rehearsal. All 641 tests passed in three batches. Production build, type checking, translations and focused lint passed. Repository lint still reports three existing errors in TranslationSelector.tsx and WordInput.tsx. |
| 2026-12-14 | 5.4 | Long text wraps below the audio control. Checked short and long words, phrases and sentences in an isolated Chrome preview with simulated review responses at mobile and desktop widths in both themes. Confirmed one Finnish translation, details reset and fixed controls. | All 641 tests passed in three batches. One Reader audio timer assertion failed in the first full run and passed alone and in its batch. Type checking, 1,090 messages and focused lint passed. Repository lint still reports three existing errors in TranslationSelector.tsx and WordInput.tsx. Live checks remain in step 8. |
| 2026-12-14 | 5.3 | Added localized native More details after reveal. Short answers leave space above it. Keyboard activation of the disclosure does not rate a card. | Checked Space, Enter, no extra requests and a closed disclosure on advance in an isolated Chrome preview. Long prompts still reserve too much width beside audio on narrow screens. |
| 2026-12-14 | 5.2 | Moved answer presentation into StudyAnswer. Forms and examples now have distinct spacing and labels. The headword translation stays hidden until reveal on forms and example recall. | All 42 session checks passed, including both Finnish versions, one translation, audio, typing and Undo. Type checking and focused lint passed. |
| 2026-12-13 | 5.1 | Queue, activation and Undo share a study projection with labeled forms, one example and allowed details. Removed the duplicate first card in the queue response. | 116 review, exposure, route, session and Undo tests passed. Type checking and focused lint passed. |
| 2026-12-13 | 4.4 | Checked one Finnish phrase through Translate, the Reader response stream and bulk history. Reopened the edited note and verified the selection. For both words and phrases, pausing and switching recall kept the same exercise, review history and schedule. | 98 focused tests and changed-file lint passed. Interactive checks remain in 8.2. |
| 2026-12-13 | 4.3b | Extracted the saved-card form for the library and study. Translate, Reader and the library share revision-aware saves and explicit conflict recovery. A failed reload keeps the draft. | 13 focused tests passed, including a failed reload, retry and subsequent edit. Type checking, translations and focused lint passed. |
| 2026-12-13 | 4.3b (API) | Added an owner-checked single-note reload with the current revision, a distinct conflict message and a refresh prompt for outdated saves. | Note API test, typecheck and translations passed. |
| 2026-12-13 | 3.5, 4.2 and part of 4.3 | Translate, Reader and bulk saves now use one note mapper. Editors retain the opening revision, support kind correction, colloquial text and selection-only changes, and hide selection on sentences. Both export paths now read the structured fields. | All 633 tests in the full run passed. Additional focused tests passed for selection-only edits and recall resumption. Type checking, 1,079 translations and changed-file lint passed. Interactive verification and the APKG sentence marker remain open. |
| 2026-12-13 | 3.4 | Queues, activation, grading and statistics use the same kind and availability rules. An unavailable typing exercise can no longer hide a due sentence direction. Reads only repair FSRS projections. | 47 exposure tests and 11 query tests passed. Disabling recall blocked grading and switching examples restored the same exercise ID and schedule. |
| 2026-12-13 | 3.3 | Anki stages structured notes and creates their exercises atomically. Enrichment keeps unrelated partial examples separate and leaves the study selection unchanged. | 52 import and CSV tests and 19 enrichment tests passed. |
| 2026-12-13 | 3.1–3.2, 4.1 | Moved duplicate checks, positions and exercise creation into the note write transaction. Added ownership, normalized language and revision checks. Brought the translation schema forward so bulk saves can read migrated history. | Repository, API, migration and translation tests passed. Verified direct and bulk saves, wrong-owner requests, mismatched languages, stale writes and retained selections. |
| 2026-12-13 | 2.3 revision | Simplified the selection constraint to bounds only. Keeping a complete selection on a sentence is harmless because its exercise rules ignore it. | Migration, draft and template tests cover the separate responsibilities. |
| 2026-12-13 | 2.1–2.4 | Added the read-only preview and transactional conversion. The mixed fixture added 17 identities and kept the suspended exercise, review and FSRS state. The original formatter and converter recovered both *impetus* examples and selected the first. | All 634 tests passed, including 7 migration tests covering rollback, invalid rows and a fresh database. Type checking, translation checks and lint on changed files passed. Rehearsal on a copy and backup restore remain in step 8. |
| 2026-12-13 | 2.2 (conversion rules) | Implemented conversion of saved notes, history and staged content. Matched both Finnish save formats. Preserved edits and flagged ambiguous text for review. | 4 synthetic [conversion tests](../../../tests/studyCardMigration.test.mjs) passed. SQL, preview and database checks remain open. |
| 2026-12-13 | 1.3–1.4 | Added kind limits to the registry and checked availability against the selected pair and forms. Introduction order and FSRS are unchanged. | 17 focused tests, all 627 project tests, type checking and lint on changed files passed. Project lint reports existing React errors in `TranslationSelector.tsx` and `WordInput.tsx`. |
| 2026-12-13 | 1.2 | Added `defaultStudyExampleIndex` for creation and `editExamples` to update pairs and selection together. A saved **No example** survives edits. | 11 draft tests, type checking and focused lint passed. Storage and editor integration follow in steps 3 and 4. |
| 2026-12-13 | 1.1 | Defined the structured note and shared example schema. New notes require both sides. Existing imports can keep incomplete text. | 7 draft tests and `pnpm typecheck` passed. Database columns are unchanged. |
| 2026-12-13 | Planning | Agreed on one saved format, optional colloquial wording, shared **No example** and a one-time migration. | 192 existing tests passed during design review. In-memory checks covered selection, JSONB matching and Anki counts. These establish the baseline only. Implementation and migration remain open. |

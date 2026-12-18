# Database migrations

> **Active** · [Documentation](../README.md)

Apply pending [migrations](../../migrations) in numeric order before deploying
the matching app. Development, builds and tests leave remote databases alone.
Check the target's migration history before choosing a starting point.

**Avoid `pnpm update-migrations` and `drizzle-kit push` for this upgrade.**
A schema push skips data backfills and conversion, and can truncate a populated
table. Use the complete SQL files through 0017 and the two runners below.

## SQL through 0017

| Migration                                                                                                    | What to check                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0000–0008                                                                                                    | Accounts, history, sets, [AI usage](../../migrations/0002_admin_usage.sql), [Premium](../../migrations/0003_profiles_and_premium.sql) and [study exercises](../../migrations/0008_multi_exercise_study_cards.sql). Existing recognition progress should survive. |
| [0009](../../migrations/0009_anki_text_import.sql)–[0011](../../migrations/0011_imported_study_progress.sql) | Anki import, [missing content](../../migrations/0010_requested_enrichment.sql) and progress transfer. To recover progress for earlier imports, [reimport into the same set](../vocabulary/anki-import.md#resume-reimport-or-undo).                               |
| [0012](../../migrations/0012_study_set_settings.sql)–[0013](../../migrations/0013_study_exposure.sql)        | Study settings and same-day repeats. The exposure backfill uses retained Gooseberry reviews. Past ungraded displays cannot be recovered.                                                                                                                         |
| [0014](../../migrations/0014_interface_locale.sql)–[0015](../../migrations/0015_reader_texts.sql)            | Interface language and Reader history. Existing accounts pick up a language on their next visit.                                                                                                                                                                 |
| [0016](../../migrations/0016_study_activity.sql)–[0017](../../migrations/0017_study_undo.sql)                | Activity and undo. The activity backfill uses retained Gooseberry reviews and the saved time zone. Deleted history and earlier time zones may be missing.                                                                                                        |

## Before running a conversion

1. Rehearse the migration and restore on a disposable database copy at the
   preceding version. Record the time and peak memory needed for the conversion.
2. Before changing the target, pause writes, including translation and import
   jobs. Take a restorable backup and keep the matching application release.
3. Set `STUDY_MIGRATION_DATABASE_URL` in the shell for each environment and
   verify the target. Both runners ignore the app's `DATABASE_URL`. Run commands
   from the project root. Preview each step before applying it.

## 0018 Convert study cards

Start at 0017. Keep the [0018 runner](../../migrations/0018_study_card_content/migrate.mjs)
and its SQL files together. Running the SQL alone skips conversion of saved
notes, translation history and pending imports.

```sh
node migrations/0018_study_card_content/migrate.mjs --preview
```

Review counts, uncertain note kinds and ambiguous example IDs. Resolve invalid
rows and repeat the preview. The conversion keeps ambiguous text editable and
uses Word as the fallback kind.

```sh
node migrations/0018_study_card_content/migrate.mjs --apply
```

Check the report for a successful conversion and the number of exercises
added. Invalid rows block the conversion. The original `sample`,
`sample_translation` and `word_forms` columns remain for comparison and for 0019. They are insufficient to restore the previous database.

## 0019 Recover joined examples

After 0018, [preview the repair](../../migrations/0019_split_study_examples/migrate.mjs)
for words and phrases with one joined pair matching the retained originals.

```sh
node migrations/0019_split_study_examples/migrate.mjs --preview
```

Review the proposed card and pair counts and any skipped IDs. The repair
splits matched pairs in order and selects the first for study. Ambiguous
candidates stay unchanged.

```sh
node migrations/0019_split_study_examples/migrate.mjs --apply
node migrations/0019_split_study_examples/migrate.mjs --preview
```

The second preview should report zero remaining cards to repair. Skipped IDs
can still appear.

## Verify or restore

Compare note counts, existing exercise IDs, Anki export identities, schedules,
reviews, imported progress, activity and exposure with the backup. Account
for any exercises added by 0018. Deploy the matching app and check opening,
editing, studying and exporting converted notes before reopening writes.

Each runner commits separately. A failure during a transaction rolls back that
step. To reverse a committed change, restore the backup and its matching app
while writes remain paused.

For an isolated check with local fixtures, run
`node --test tests/studyCardMigration.test.mjs tests/splitStudyExamplesMigration.test.mjs`.

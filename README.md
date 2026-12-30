# Gooseberry

Gooseberry is a vocabulary app for translating words, phrases and short sentences, saving useful entries, studying them here, and exporting them to Anki.

Browse the [documentation](docs/README.md) for feature guides and deployment instructions.

## What It Does

- Translates text with grammar, frequency, word forms and examples
- Opens a streaming chat about a translation from **⋮ → Ask AI** or **⋮ → Etymology**
- Saves translation history and [Reader texts](docs/reader/history.md)
- Supports [word lookup and sentence playback](docs/reader/translation-and-playback.md) while reading
- Organizes vocabulary in [study sets](docs/vocabulary/study-sets.md) and suggests missing content on request
- Schedules up to five [exercises per note](docs/study/cards.md) independently with FSRS
- Imports Anki decks with learning progress and exports vocabulary in `.csv` and `.apkg` formats

## Interface Languages

The [interface language](docs/maintenance/localization.md) starts in English
or Russian based on the browser's preferences. Signed-in users can change it
in [Profile](docs/accounts/profiles-and-premium.md).

## Supported Translation Directions

Source and target selectors support 21 configured languages, including Finnish,
Russian, English, German and Norwegian. See the current
[language list](src/components/ui/Languages.ts).

## Export Options

Choose an Anki deck (`.apkg`) for ready-to-study cards or a spreadsheet
(`.csv`) for editable text and incomplete notes. See [export formats and
pronunciation](docs/vocabulary/anki-export.md).

## Study in Gooseberry

Study a single set, a selection or your whole library. Due reviews come first.
New notes start with recognition, followed by production. Typing, forms and
example recall then become available where applicable. See [study order and same-session
repeats](docs/study/order.md), [rating and saving answers](docs/study/sessions.md)
and [undo](docs/study/undo.md).

## Import Anki Vocabulary

Choose **Import Anki deck** in Study Sets to preview a local `.apkg` and map
its fields. **Keep Anki learning progress** is enabled by default for matching
exercises. The archive and media stay on your device. See [import, reimport
and limits](docs/vocabulary/anki-import.md).

## Development

Use Node 26.15.1 (see `.nvmrc`) and pnpm 11.29.1 (pinned in `package.json`).
The `engines.node` setting keeps Vercel on Node 26.x.
`pnpm-lock.yaml` is the dependency lockfile.
Vercel's install and build commands explicitly use pnpm 11.29.1 in `vercel.json`
to avoid its legacy package-manager auto-detection. Update those commands together
with `packageManager` when changing pnpm versions.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm build` to validate changes.
The production build needs network access to download the Google font. See
[manual feature checks](docs/maintenance/manual-checks.md) for UI scenarios.

Before deploying, follow the [database migration guide](docs/maintenance/migrations.md).
Apply the full SQL migrations through 0017, including the exposure and activity
backfills. Use the runners for [0018 study card conversion](docs/maintenance/migrations.md#0018-convert-study-cards)
and [0019 example recovery](docs/maintenance/migrations.md#0019-recover-joined-examples).
**Avoid `drizzle-kit push` for this upgrade.** It skips conversion and may
truncate a populated table. Development, builds and tests do not apply remote
migrations. Tests use local SQLite/PGlite fixtures and mocked AI calls.

Install/dev/build prepares the local SQL.js WASM used by the import worker.
`ENRICHMENT_DAILY_TOKEN_LIMIT` defaults to 100,000 reserved tokens per user per
UTC day. Zero disables new generation. See
[usage and quota details](docs/accounts/admin-and-quotas.md) before changing limits.

The [OpenAI configuration](src/lib/openai/config.ts) defines the model defaults.
Use `OPENAI_TRANSLATION_MODEL` for translation, `OPENAI_TEXT_ANALYSIS_MODEL` for
text analysis, and `OPENAI_ENRICHMENT_MODEL` for word-set enrichment.
Word chat uses the default text model. `OPENAI_REASONING_EFFORT` sets the
effort for all text features and defaults to `low` if unset or unrecognized.
Choose a value supported by each
configured text model. `OPENAI_TTS_MODEL` and `OPENAI_TTS_VOICE` configure speech.

Linting uses Oxlint with the migrated Next.js, TypeScript, React, import, and
accessibility rules in `.oxlintrc.json`. Prettier remains the formatter. The React
Compiler rules are explicitly enabled to preserve the previous checks; their
Oxlint implementations are experimental. Existing application lint findings are
still reported as errors or warnings, rather than suppressed during migration.

The migration preserves 80 rules, with two coverage gaps: Next.js's
`no-location-assign-relative-destination` is not implemented in Oxlint, and
`react/no-deprecated` needs the separate type-aware `typescript/no-deprecated`
rule. JSX variable tracking is built in; the old React Compiler `config` and
`gating` rules do not apply to Oxlint's fixed compiler configuration.

TypeScript 7 runs `pnpm typecheck` and the Next.js build's type checks through
`experimental.useTypeScriptCli`. Test helpers explicitly import
`@typescript/typescript6` for its `transpileModule` API, which TypeScript 7.1 does
not provide. The two packages expose separate `tsc` and `tsc6` commands. Keep the
compatibility package until those helpers no longer need the TypeScript 6 API.
Node types follow the Node 26 runtime, and NextAuth stays on the v5 beta release
track.

## Maintenance checks

Run `pnpm maintenance --dry-run` to preview the checks. Run `pnpm maintenance`
with a signed-in Codex CLI on `PATH` to execute them. Check `codex --version`
after switching Node versions if you installed the CLI through npm.

The runner prepends `harness/maintenance.md` to each Markdown file directly
under `harness/maintenance/`. Checks run in filename order, each in a fresh
Codex session with live search and automatic approval review.
Review the prompts before running them, since they can edit the checkout.
The terminal shows progress. Each run replaces `harness/reports/latest.md`
with a local summary of findings and recommended actions. If a check fails,
the runner stops and the report identifies any checks it skipped. Use
`pnpm maintenance --verbose` for full Codex output. A dry run leaves the
report unchanged.

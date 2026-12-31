# To-do

## Urgent

### Repository review

- [ ] Analyze the 16 findings in the local report `harness/reports/wtf_log.md` from 2026-12-20. Prioritize fixes by risk of data loss, impact on users and likelihood. Briefly explain the recommended order.

## Medium

### Statistics

- [ ] Show usage for translations, study and read mode separately so users can compare them at a glance. Remove repeated information and replace long paragraphs with short labels and key figures.

### Study cards

- [ ] In **Edit card**, let users turn the **Word forms** exercise off or back on for that card without deleting the saved forms. Place the switch directly below the original and translation fields, above the exercise inputs.
- [ ] Add **Exercise history** to the card view’s three-dot menu. Open a modal listing past exercise attempts for that card. For yes/no exercises, show whether each attempt was successful when that information is available.

### Study streaks

- [ ] Let users spend 3 leaves to make up for one skipped study day and restore their streak.

## Low

### Dependency updates

- [ ] **pnpm 11.29.1 → 12.30.1.** Update `packageManager`, both Vercel commands and the README together; review any lockfile changes and preserve build approvals and the Drizzle/esbuild override. Verify a clean frozen install on Node 26.15.1, SQL.js WASM preparation, tests, typecheck, lint, build and a cold Vercel preview using pnpm 12.30.1.
- [ ] **ts-fsrs 5.4.2 → 6.0.1.** Follow the [package migration guide](https://open-spaced-repetition.github.io/ts-fsrs/guide/migration), explicitly retaining the existing FSRS-6 model. Adapt the removed `elapsed_days` field and state mappings; plan scheduler-version changes so automatic history replay preserves existing due dates and imported baselines. Verify all ratings and learning steps, stored/imported cards, deterministic replay and undo, then run tests, typecheck, lint and build.

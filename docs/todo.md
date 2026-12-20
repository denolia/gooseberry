# To-do

## Dependency updates

- [ ] **Low — pnpm 11.29.1 → 12.30.1.** Update `packageManager`, both Vercel commands and the README together; review any lockfile changes and preserve build approvals and the Drizzle/esbuild override. Verify a clean frozen install on Node 26.15.1, SQL.js WASM preparation, tests, typecheck, lint, build and a cold Vercel preview using pnpm 12.30.1.
- [ ] **Low — ts-fsrs 5.4.2 → 6.0.1.** Follow the [package migration guide](https://open-spaced-repetition.github.io/ts-fsrs/guide/migration), explicitly retaining the existing FSRS-6 model. Adapt the removed `elapsed_days` field and state mappings; plan scheduler-version changes so automatic history replay preserves existing due dates and imported baselines. Verify all ratings and learning steps, stored/imported cards, deterministic replay and undo, then run tests, typecheck, lint and build.

## Study

- [ ] Carry partial progress toward the next leaf across [study days](study/progress.md#the-study-day). Check whether removing the counter’s daily reset is enough for 7 answers today and 13 tomorrow to earn one leaf.

## Statistics

- [ ] Show usage for translations, study and read mode separately so users can compare them at a glance. Remove repeated information and replace long paragraphs with short labels and key figures.

# React Compiler adoption and performance check

> **Proposed** · [Documentation](../README.md)

Gooseberry ships with React Compiler off. Keep the React lint rules enabled.
Start with [CardEditor](../../src/components/anki/CardEditor.tsx) because you
can repeat edits on the same note without saving or waiting for the network.
The question is whether typing and opening example controls get faster.

## 1. Prepare one opt-in experiment

Use a trial branch, the [project toolchain](../../README.md#development) and
a working local sign-in with a test account. The commands below use Bash or
Zsh. The trial flag and compiler dependency are absent from the default app.

```sh
git switch -c trial/react-compiler
pnpm install --frozen-lockfile
pnpm add -D -E babel-plugin-react-compiler@1.0.0
```

In [next.config.ts](../../next.config.ts), add this property inside
`nextConfig`, alongside `experimental`. Leave the other settings and the
`next-intl` wrapper intact.

```ts
reactCompiler:
  process.env.REACT_COMPILER_TRIAL === "1"
    ? { compilationMode: "annotation" }
    : false,
```

Put `"use memo";` on the first line **inside the body** of `CardEditor`,
before `const { t } = useI18n()`. Leave `"use client"` at the top of the file.
[Next.js annotation mode](https://nextjs.org/docs/app/api-reference/config/next-config-js/reactCompiler)
limits compilation to opted-in functions. Keep existing manual memoization
and all other code identical for both builds.

Install the React Developer Tools browser extension for the verification
step. Run `REACT_COMPILER_TRIAL=1 pnpm dev`. In **Study Sets**, choose **Open**
on a set. On a word with several examples, choose **⋯ → Edit card**.
In React DevTools → **Components**, find `CardEditor` and check for the
[Memo ✨ badge](https://react.dev/learn/react-compiler/installation#verify-your-setup).
If it's missing, check the directive, flag and compiler diagnostics before
timing anything. Stop the dev server with Ctrl+C.

## 2. Compare two production builds

Run one build at a time from the same directory. Start with **A**.

```sh
export REACT_COMPILER_TRIAL=0
pnpm build && pnpm start
```

Open `http://localhost:3000`, reload the page and take the measurements below.
Stop the server with Ctrl+C before rebuilding. For **B**, run the same steps
with the compiler enabled.

```sh
export REACT_COMPILER_TRIAL=1
pnpm build && pnpm start
```

The flag takes effect at **build time**. Restarting the server alone reuses
the previous client bundle. In another terminal, you can check the last
build with the following command. Expect `false` for A and
`{ compilationMode: 'annotation' }` for B on Next.js 16.5.3.

```sh
node -p 'require("./.next/required-server-files.json").config.reactCompiler'
```

### Measure in Chrome

1. Use the same computer, browser, viewport, language and saved note.
   In DevTools → **Performance → Capture settings**, use the same CPU setting
   for both runs. Try 4× slowdown if the interactions are too short to
   distinguish. Keep network throttling off.
2. Open **Edit card** and let the page settle. Practice each action once,
   then **Cancel** and reopen the same note. Use **Record** without reloading.
3. **Typing** — expand **Word forms, notes & tags**. Start recording, click
   **Notes** and type `abcde` one key at a time, pausing for about a second
   between keys. Stop recording. Measure just the five keyboard interactions.
   Cancel and reopen the note.
4. **Examples** — start a new recording. Click **Edit** beside **Examples**,
   pause, then click **Close**. Repeat for five pairs. Stop recording.
   Measure only the five opening clicks. Cancel without saving.
5. In each trace, hover over the relevant events on the
   [Interactions track](https://developer.chrome.com/docs/devtools/performance/reference#interactions).
   Record the time from input to next paint in milliseconds. If shown in
   parts, add input delay, processing time and presentation delay. Ignore
   pauses between actions. Sort the five times and take the middle value.

Repeat in reverse order, **B then A**, to check for warm-up effects. Use a
fresh reload for each run. Keep each action's numbers separate. Run the
[behavior checks](#3-check-behavior-before-expanding) on B before switching
back to A.

| Action                | A median (ms) | B median (ms) | B repeat (ms) | A repeat (ms) |
| --------------------- | ------------- | ------------- | ------------- | ------------- |
| Type in Notes         |               |               |               |               |
| Open example controls |               |               |               |               |

Lower is better. Subtract B from A for the time saved. If the winner changes
or the difference is about as large as the variation between repeats of the
same build, treat the result as inconclusive. The badge confirms compilation.
The interaction timings tell you whether it helped.

## 3. Check behavior before expanding

- On a disposable note, edit text, switch the study example, save and reopen.
  Check that both changes persist. Cancel a second edit and verify it was
  discarded.
- In **Translation**, scroll past two page boundaries with more than 100
  history entries, then scroll back up. Check that the rows change, the
  list grows, and selecting a row opens the right translation. Repeat at a
  narrow viewport. Verify that switching source languages closes the
  character picker and preserves the draft.
- Keep [HistoryList](../../src/components/ui/WordInput.tsx) opted out with
  [`"use no memo"`](https://react.dev/reference/react-compiler/directives/use-no-memo).
  In a trial with compiler 1.0.0 and TanStack Virtual 3.15.4, automatic
  memoization cached the first page's height even after six pages loaded.
  Retest scrolling and pagination before considering removal of the directive
  and its one-line Oxlint exception.

## 4. Decide and roll back

Keep the opt-in only if an interaction improves consistently, the other
shows no repeatable slowdown and the behavior checks pass.

For a successful trial, replace the temporary flag with
`reactCompiler: { compilationMode: "annotation" }`. Run `pnpm lint`, `pnpm test`,
`pnpm typecheck` and `pnpm build` on that final configuration. Commit the
setup and first opt-in together.

For the next experiment, try filtering **Study Sets**
in [WordSetList](../../src/components/anki/WordSetList.tsx). Compare the last
accepted build with just that one extra opt-in. Keep each adoption separate
so it can be reverted independently. Recheck compiler support before trying
`ReviewSession`, `TextAnalyzer` or `WordInput`. Compiler 1.0.0 skipped these
functions during the initial scan due to unsupported control flow, including
`try/finally` and `for await`.

For a regression or no clear benefit, stop the trial server. Commit the
four trial files on the trial branch so the edits stay there. Switch back
to the original branch without merging. Run `unset REACT_COMPILER_TRIAL`,
`pnpm install --frozen-lockfile` and `pnpm build` to restore the original
dependencies and client bundle.

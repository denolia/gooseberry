# Dependency and infrastructure check

Run a quick maintenance review from the repository root. Identify worthwhile
updates, add actionable tasks to `docs/todo.md`, and return a short Markdown
report. The only file you may change is `docs/todo.md`. Do not install or
upgrade anything, regenerate the lockfile, run migrations or deploy.

## Check the current state

1. Read `AGENTS.md`, the development notes in `README.md`, `docs/todo.md` and
   `docs/done.md`. Check `.nvmrc`, `package.json`, `pnpm-lock.yaml`,
   `pnpm-workspace.yaml`, `vercel.json` and any CI or container configuration
   present. Compare runtime and tool pins across development, build and hosting.
   Record the active Node and pnpm versions separately from the project pins.
2. Use the lockfile for resolved versions. Run `pnpm outdated --format json`,
   `pnpm audit --prod --json` and `pnpm audit --json` when available. Inspect
   the output even on a nonzero exit. The full audit includes production
   findings, so count them only once.
3. Check current registry metadata, official advisories, release notes and
   support schedules for relevant updates. Prefer supported stable releases
   and Node LTS. Respect intentional pins and prerelease tracks. Check peer
   requirements, hosting support and actual usage before recommending a bump.
   For Next.js, consult the installed upgrade guide under
   `node_modules/next/dist/docs/` when available.
4. Separate the risk of waiting from the risk of upgrading. Check for breaking
   APIs, changes to stored data, and build or deployment incompatibilities.
   Distinguish an audit match from confirmed exposure. If a check fails or
   evidence is missing, report the gap and continue with verified findings.
   Never interpret an unavailable audit as clean or guess a target version.

## Prioritize

Assign each finding to one group. Group packages that should move together.

- **Urgent** — Security fixes with significant exposure, unsupported runtimes,
  or imminent build or deployment failures.
- **Medium** — Relevant bug fixes, compatibility work or approaching support
  deadlines that warrant a planned update.
- **Low** — Routine patches, tooling and housekeeping with little cost to waiting.
- **Blocked** — A concrete prerequisite prevents a safe update. Name it and
  what would unblock the work. Flag urgent blocked risks in the summary too.
  A major version alone is not a blocker.

## Update the checklist

Under `## Dependency updates` in `docs/todo.md`, create one checkbox per
actionable update or coordinated batch, ordered Urgent, Medium, Low. Create
the section only when needed. Follow this example for an urgent task.

```md
- [ ] **Urgent** — Update <package or tool> from <current> to <target> to <reason>. Verify <specific behavior>.
```

Use the matching priority label. Search the entire checklist for equivalent
work first. Refresh an existing open task in place if its target or priority
changed. Preserve user notes, unrelated edits and completed items. Only add
work beyond a completed task when the current repo shows a new need. Keep
blocked findings in the report only. Leave the file unchanged if there is
nothing new to add or revise. Verify the diff and commit only this check's
checklist edits as one atomic commit following `AGENTS.md`.

## Return the report

Start with the date, the most important action, and production versus
development-only audit counts. Use four headings in order, **Urgent**,
**Medium**, **Low**, **Blocked**. Write “None” for an empty group when checks
are complete. Give each finding one line covering the package or tool,
current → recommended version, why it matters, upgrade risk (low, medium or
high) and the main thing to verify or unblock.

Link primary sources for security or support deadlines. Finish with any
incomplete checks and the number of tasks added or revised in `docs/todo.md`.
Include the commit hash if the checklist changed. Report a failed write or
commit explicitly. Keep the report brief and skip packages already current.

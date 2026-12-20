# Loop engineering

Keep repeatable maintenance checks in `harness/maintenance/`. Each Markdown
file is a standalone prompt. Specify what to inspect, what may change, how to
verify the result and what to report. Use a numeric filename prefix when
order matters.

Run `pnpm maintenance --dry-run` to preview the queue. When asked to run the
checks, use `pnpm maintenance`. It runs each prompt in a fresh Codex session
in filename order against the same checkout. The runner stops if Codex exits
with a nonzero status. Never invoke the runner from inside a check.

Use `docs/todo.md` to carry findings between runs. Check open tasks and
`docs/done.md` before adding work. Refresh matching tasks in place and
preserve unrelated edits. Report blockers with the condition for retrying.
Leave implementation for a separate task. When that work is verified, move
its completed checklist entry to `docs/done.md`.

# Atomic commits

Always commit completed changes after verifying them, unless the user
explicitly asks otherwise. Make one atomic commit per independent change
with a descriptive message. Review the diff and stage only your own changes.
Keep unrelated work and existing staged edits out of the commit.

For maintenance checks, commit each check's own checklist edits before the
next check starts. Skip empty commits. If you cannot isolate your changes
or the commit fails, report what remains uncommitted. Push only when asked.

# Testing

Keep tests focused on the core behavior being added or changed. Skip tests for
configuration and routine service wiring. For UI translations, add only the
minimum coverage needed to verify that localization works.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

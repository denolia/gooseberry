# Development

Make one atomic commit per independent change with a concise message.

In `docs/todo.md`, group tasks by priority (`## Urgent`, `## Medium`,
`## Low`, in that order), then by topic (`###`) within each priority.

When completing a task from `docs/todo.md`, commit the work first. Then
move the task to `docs/done.md` in a follow-up commit. End each entry with
the date and short hash of the commit that completed the task, formatted
as (YYYY-MM-DD, `short-hash`).

# Testing

Keep tests focused on core behavior. Skip configuration and routine
service wiring. Keep UI translation coverage minimal.

# Maintenance

Run recurring repository checks with `pnpm maintenance`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

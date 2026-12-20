# Dependency and infrastructure check

Check libraries, Node.js, pnpm and deployment infrastructure for worthwhile
updates. Separate production audit findings from development-only findings.

Give a short report grouped by **Urgent**, **Medium**, **Low** and **Blocked**.
For each update, show current → recommended version, the risk of waiting
and the risk of upgrading. Keep blocked items in the report only.

In `docs/todo.md`, put `### Dependency updates` under each applicable
priority heading (`## Urgent`, `## Medium` or `## Low`). Keep one checkbox
per actionable update or related batch. Include the target version and
what to verify after upgrading.

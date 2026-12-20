# Dependency and infrastructure check

Check libraries, Node.js, pnpm and deployment infrastructure for worthwhile
updates. Separate production audit findings from development-only findings.

Give a short report grouped by **Urgent**, **Medium**, **Low** and **Blocked**.
For each update, show current → recommended version, the risk of waiting
and the risk of upgrading. Keep blocked items in the report only.

Edit only `docs/todo.md`. Under `## Dependency updates`, add or refresh one
checkbox per actionable update or related batch, ordered by priority.
Include the priority, target version and what to verify after upgrading.

# Shared maintenance instructions

Run only the check below. Never invoke the maintenance runner from a check.
Report blockers and what would unblock them. Leave implementation for a
separate task.

Edit only `docs/todo.md` by default. If a check specifies its own output
files, edit only those. For checklist updates, check both `docs/todo.md` and
`docs/done.md` before adding work. Refresh matching tasks in place.
If anything changed, commit only this check's edits before finishing.

The runner saves your final response in the maintenance report. Return at
most four short Markdown bullets, without a heading or logs. Summarize what
you checked and changed, then pair each important issue with a concrete next
action. Prioritize urgent risks and gaps in coverage. Group minor findings
and point to the relevant file for details. If all is clear, say so in one line.

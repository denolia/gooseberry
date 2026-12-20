# Shared maintenance instructions

Run only the check below. Never invoke the maintenance runner from a check.
Report blockers and what would unblock them. Leave implementation for a
separate task.

Edit only `docs/todo.md` unless the check explicitly calls for moving tasks
to `docs/done.md`. Check both lists before adding work. Refresh matching
tasks in place. If anything changed, commit only this check's checklist
edits before finishing.

The runner saves your final response in the maintenance report. Return at
most four short Markdown bullets, without a heading or logs. Summarize what
you checked and changed, then pair each important issue with a concrete next
action. Prioritize urgent risks and gaps in coverage. Group minor findings
and point to the checklist for details. If all is clear, say so in one line.

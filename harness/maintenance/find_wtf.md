# Find the first real WTF

Read the project's source file by file. Follow calls and check tests to
confirm how the app actually behaves. Stop at the first new, concrete
problem with serious consequences, such as lost data, silently wrong
results or a broken core workflow. Skip nitpicks, speculation and issues
already recorded in `docs/wtf_log.md`.

Append one dated entry to `docs/wtf_log.md`, creating it if needed. Give
the trigger, expected and actual behavior, impact, file and line evidence,
and a recommended next step. Edit only this log.

If you find nothing that qualifies, leave the log untouched and report
how much of the source you reviewed.

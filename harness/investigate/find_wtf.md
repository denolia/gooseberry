# Find real WTFs across the repository

Create or resume `harness/reports/wtf_log.md`. Edit only this report.

## Coverage

Before reviewing, mirror the repository tree in a nested Markdown checklist.
Include tracked and non-ignored untracked files except the report itself.
Mark each file `[ ]` pending and `[x]` only after review. Note blockers beside
unchecked files and continue with the rest. Save progress as you go.

On resume, preserve findings, reconcile the tree and reopen changed files.
Continue through every pending file. Finish with reviewed and pending counts.
Only mark the scan complete when no files remain unchecked.

## Findings

Follow calls and check tests to verify serious problems such as data loss,
silently wrong results or broken workflows. Skip nitpicks and speculation.

Record each distinct issue immediately in the same report. Include the date,
trigger, expected and actual behavior, impact, file and line evidence, and
recommended next step. Then continue the review, including the rest of the
current file. Never stop at the first finding.

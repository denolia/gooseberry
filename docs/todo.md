# To-do

## Dependency updates

- [ ] **Security** — Update Next.js, React, React DOM and Zod, then refresh `pnpm-lock.yaml`.
- [ ] **Application libraries** — Group medium-priority updates by feature and apply one group at a time.
- [ ] **Maintenance** — Update formatting and linting tools, type definitions and remaining patch versions.

## Separate project

- [ ] Migrate to FSRS v6.

## Study

- [ ] Trace how spaced repetition works, from [rating an answer](study/sessions.md) to calculating the next due date and deciding [when the card appears again](study/order.md).
- [ ] Let users edit the current card without leaving the study session.
- [ ] Carry partial progress toward the next leaf across [study days](study/progress.md#the-study-day). Check whether removing the counter’s daily reset is enough for 7 answers today and 13 tomorrow to earn one leaf.

## Statistics

- [ ] Show usage for translations, study and read mode separately so users can compare them at a glance. Remove repeated information and replace long paragraphs with short labels and key figures.

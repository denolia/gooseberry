# Study progress and the study day

> **Active** · [Documentation](../README.md)

Open **Stats** from the account menu to see daily counts, the activity calendar,
lifetime leaves and streaks. **Study Sets** shows your leaves and current streak.
The reviewer also shows progress toward the next leaf.

## What earns credit

Every saved answer in Gooseberry counts once, including **Ok** on a new card
and **No** or **Again** on a repeat. These count across all sets and devices.
Looking at a card, importing Anki history and retrying an already saved answer
earn no extra credit.

- You earn **one leaf for every 20 answers**. Progress carries over between
  study days, even if you take a break. Seven answers today and thirteen
  tomorrow earn one leaf. **Stats** shows it on the day of the twentieth answer.
- **One saved answer** keeps your streak going for the day. If you studied
  yesterday, your streak stays active until today ends, even before your
  first answer.

Deleting a note or set preserves earned credit. [Undo](undo.md) removes credit
from the original study date. The corrected answer counts on the date the
server accepts it.

## The study day

Your study day starts at **2 am in your device’s time zone**. An answer at
1:59 am counts toward yesterday. At 2 am, today’s counts start, each set’s
[new-word allowance](order.md#new-words-per-day-per-set) resets and due
[repeats](order.md) can return. Your streak follows the same schedule.

Gooseberry follows your device when you change time zones. **Stats** shows
the active zone. If the browser can’t report one, Gooseberry uses your
previously saved zone or UTC.

Earlier answers keep their dates. If travel repeats a date, its answers
count together. A skipped date can break a streak.

If the clock jumps from 1:59 am to 3 am, the day starts at 3 am.
If 2 am happens twice, only the first one starts a new day.

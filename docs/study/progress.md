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

The day starts at **2 am** in the study time zone saved in **Profile**. The
default is UTC. The same boundary governs daily counts, streaks,
[new words and same-day repeats](order.md). If daylight saving time skips
2 am, the reset moves past the gap. If 2 am occurs twice, the later one applies.

Changing the zone takes effect at the next reset in the old zone. The following
day ends at the next 2 am in the new zone, so it can be shorter. Earlier answers
keep their dates. Travel can repeat a date, which combines its counts, or skip
a date, which breaks a streak.

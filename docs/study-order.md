# Study order, daily limits, and reviews

## Study order at a glance

1. **Due exercises come first.** The queue orders eligible Learning, Review and Relearning cards by due time across all selected sets, earliest first. **Repeat due only** includes just these cards.
2. **New exercises follow.** Each set ranks eligible cards by type (recognition → production → typing → word forms → example recall), then by note position. With multiple sets, take the first card from each set, then the second from each, and so on.
3. **The current prompt stays in place.** When the browser fetches more cards, newly due exercises move ahead of waiting New cards. [Undo](study-undo.md) gives resumed prompts priority.

### Why a word can repeat in one session

Each exercise has its own schedule. Showing any card marks its note as seen. Until the next 2 am in the study time zone, the queue skips recognition, production and typing for that note **only if the next card is in Review or Relearning**. New and Learning cards can still appear, as can word forms and examples.

For example, choose **Ok** on recognition at 12:00 and production at 12:01. Even after typing at 12:02 and word forms at 12:03, recognition is due at 12:10 and production at 12:11. Both return with the **Learning** label. The [reviewer](../src/components/review/ReviewSession.tsx) shows the current exercise's state as **New**, **Learning**, **Review** or **Relearning**.

## Independent exercises and saved introductions

The [template registry](../src/lib/review/templates.ts) defines which exercises a note can offer.

| Exercise        | Prompt → answer                     | Note kinds             | Required content       |
| --------------- | ----------------------------------- | ---------------------- | ---------------------- |
| Recognition     | Source → translation                | Word, phrase, sentence | Source and translation |
| Production      | Translation → source                | Word, phrase, sentence | Source and translation |
| Type the source | Translation → typed source          | Word, phrase           | Source and translation |
| Word forms      | Source → forms                      | Word                   | Source and forms       |
| Example recall  | Translated example → source example | Word, phrase           | Selected complete pair |

A new note starts with recognition. Saving it unlocks production. Once both have saved progress, the remaining types unlock **together** where available. Forms and examples do not require a typing grade. All introductions can happen on the same day. The server checks [prerequisites](../src/db/studyPolicy.ts) before batching and again on submission.

Missing content pauses only dependent exercises and preserves their IDs and history. Previously studied exercises keep their schedules even when an earlier direction is untouched. For example, an [Anki import](anki-personal-export-analysis.md) can have progress on recognition and typing while ordinary production is still New. In that case a typing review can be followed immediately by a production introduction.

## Shared queue and returning exercises

`/study` handles one, selected, or all owned sets across language pairs. Due-only excludes New exercises while retaining due Learning/Review/Relearning. Existing single-set URLs remain supported.

The [server queue](../src/db/reviewRepo.ts) repairs missing or outdated FSRS projections for existing cards. Before ranking, it checks ownership, note kind and content, suspension, burial, prerequisites, due time, allowance and exposure. Learning steps have no special priority over overdue reviews.

The server ranks New and scheduled cards separately within each set by [exercise type](../src/lib/review/policy.ts), note position, note ID and card ID. For scheduled cards, this rank only breaks due-time ties. Set ID and card ID break any remaining ties. The server ranks candidates before skipping excluded IDs and returns up to 20 cards per request.

The [browser](../src/lib/review/queue.ts) refills when five or fewer cards remain or the scheduled buffer runs low. It appends incoming New cards after buffered New cards, preserving their order. While a card is active, the browser also checks for cards at the next due time, on focus and at the day boundary. These checks stop when the session is complete. A post-save refill requested during an older fetch runs after that fetch.

The FSRS adapter uses 90% desired retention, 1- and 10-minute learning steps, a 10-minute relearning step, and no interval fuzz. New exercises have Ok (Good); Simple mode maps No/Yes to Again/Good, and Full mode exposes all four ratings. Typed comparison gives feedback; the learner chooses the rating. Future exercises are never pulled forward merely to fill a batch.

## Exposure and the shared 2 am day

Exposure starts when the prompt appears, even without a grade. It follows the note ID across sets and sessions. Separately saved copies of the same text have independent exposure. Deferral leaves FSRS due dates unchanged.

For a note unseen today, the [server](../src/db/studyExposurePolicy.ts) selects at most one due recognition, production or typing card in Review/Relearning, even if several appear in the library's ready count. It picks the earliest due card, breaking ties in that type order. If the browser already has that card, the server skips it without substituting another card from the group.

Prefetch alone records nothing. On display, the browser immediately filters waiting cards and late refills while recording exposure in the background. A card already buffered in another tab or device can still appear. See [exposure behavior and persistence](native-review-architecture.md#exposure-and-the-2-am-reset).

Exposure, allowances, rewards and streaks share one day context. The default zone is UTC. PostgreSQL moves nonexistent spring 2 am past the gap and uses the later ambiguous fall 2 am. A requested zone change takes effect at the current day's next boundary; the transition day ends at the new zone's next 2 am and can be short. Earlier activity dates/zones are immutable. Travel can repeat a date (counts merge) or skip one (calendar streak continuity breaks).

## New-word allowance

Profile sets **new words per day per set**, default 20, configurable from 0 to 1,000. Zero pauses wholly unseen words. Each set has its own allowance: five fresh sets can admit 100 words at the default limit.

A word consumes a slot when its first native completion is saved. New saves use accepted activity time, with native review time as a fallback for legacy history. Prefetch and exposure do not consume slots. Eligible unseen words are chosen in position/UUID order before card batching and exclusions. Refills cannot open another cohort; unused allowance does not accumulate.

Already-started words retain unlocked siblings and due repetitions, including when the setting is zero. Imported studied progress marks a word as started without spending allowance. Canonical history and imported baselines preserve this across projection rebuilds. Unavailable recognition cannot reserve an unseen slot. Up to five exercises can eventually be introduced per admitted word; this is a word allowance, not an exercise cap.

## Leaves, history and streaks

Every successfully committed native exercise counts globally, including New Ok, No/Again, and every other saved rating. Twenty completions earn one leaf. Twelve saves in one set and fifteen in another yield one leaf plus 7/20. Partial progress resets when the credited date advances; earned full leaves remain in the lifetime total. Any saved completion qualifies for a streak; yesterday preserves the current streak while today is still empty.

Activity receipts survive content deletion and are unique by review UUID. Imports, projection rebuilds, displays, failed transactions and duplicate retries earn nothing. A retry after rollover returns its original credited date. Historical backfill includes retained native reviews only, using the saved zone as an approximation where historical snapshots are unavailable.

The library shows daily progress and expandable history. Heatmap shading reflects saved completions, including partial days; tooltips and a daily table provide date/count equivalents. The reviewer advances provisional progress immediately on each valid rating, gently animates its stable header HUD, and briefly pulses the leaf counter when a leaf is earned. UUID-keyed optimistic activity reconciles with server receipts after pending saves settle and a one-second quiet period; failed saves remove only their own provisional credit, while retries never count twice. Review writes themselves remain immediate to preserve scheduling and unlocks. Reduced-motion preferences are respected. Routine saves stay silent and never hold advancement or exit. Actual failures retain a fixed Retry/Ignore notice without shifting the exercise. Background saves still have no persistent browser outbox.

Completion messages identify due-only exclusions, exposure deferral, future due times, exhausted allowances, and partial daily effort. See [optimistic review updates](optimistic-review-updates.md).

Implementation: [queue/save](../src/db/reviewRepo.ts), [allowances](../src/db/studyAllowance.ts), [day](../src/db/studyDay.ts), [activity](../src/db/studyActivityRepo.ts), [reviewer](../src/components/review/ReviewSession.tsx). Regression checks cover [introductions](../tests/studyIntroduction.test.mjs), [scopes](../tests/studyScopes.test.mjs), [exposure](../tests/studyExposure.test.mjs), [allowances](../tests/studyAllowance.test.mjs), [activity](../tests/studyActivity.test.mjs), and [session behavior](../tests/reviewSession.test.mjs).

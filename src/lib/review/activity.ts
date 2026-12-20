import type { StudyDay } from "./exposure";

export const COMPLETIONS_PER_LEAF = 20;

export function leafCount(completions: number) {
  return Math.floor(completions / COMPLETIONS_PER_LEAF);
}

// Credit each leaf to the day that crossed its threshold.
export function dailyLeafCount(totalThroughDay: number, completions: number) {
  return leafCount(totalThroughDay) - leafCount(totalThroughDay - completions);
}

export type StudyActivityDay = {
  date: string;
  completions: number;
  leaves: number;
};
export type StudyActivity = {
  studyDay: StudyDay;
  // Progress is the lifetime remainder, even on a day with no answers.
  today: StudyActivityDay & { progress: number };
  totalLeaves: number;
  currentStreak: number;
  longestStreak: number;
  days: StudyActivityDay[];
};

const DAY_MS = 86_400_000;
const dateNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
const dateString = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10);

// Project a small client-side receipt ledger over the last authoritative total.
// Recompute from that baseline so overlapping saves, retries and rollbacks never
// apply another completion or leaf to an already optimistic value.
export function projectStudyActivity(
  baseline: StudyActivity,
  dates: Iterable<string>,
  studyDay = baseline.studyDay,
): StudyActivity {
  const daily = new Map(baseline.days.map((day) => [day.date, { ...day }]));
  if (!daily.has(baseline.today.date))
    daily.set(baseline.today.date, { ...baseline.today });
  let total =
    baseline.totalLeaves * COMPLETIONS_PER_LEAF + baseline.today.progress;
  let firstChanged: string | undefined;
  for (const date of dates) {
    const day = daily.get(date) ?? { date, completions: 0, leaves: 0 };
    day.completions++;
    daily.set(date, day);
    total++;
    if (!firstChanged || date < firstChanged) firstChanged = date;
  }
  // A late credit can move a leaf on a later day. Work back from the lifetime
  // total so earlier answers outside the calendar still count.
  const affected = [...daily.keys()].filter(
    (date) => firstChanged && date >= firstChanged,
  );
  let runningTotal = total;
  for (const date of affected.sort().reverse()) {
    const day = daily.get(date)!;
    day.leaves = dailyLeafCount(runningTotal, day.completions);
    runningTotal -= day.completions;
  }
  const date = studyDay.creditedDate ?? baseline.today.date;
  const todayNumber = dateNumber(date);
  const days = Array.from(
    { length: baseline.days.length || 365 },
    (_, index) => {
      const date = dateString(
        todayNumber - (baseline.days.length || 365) + 1 + index,
      );
      return daily.get(date) ?? { date, completions: 0, leaves: 0 };
    },
  );
  const today = days.at(-1)!;
  const ranges = [...daily.values()]
    .filter((day) => day.completions > 0)
    .map((day) => ({ start: dateNumber(day.date), end: dateNumber(day.date) }));
  // The server's current streak can extend beyond the returned calendar range.
  if (baseline.currentStreak > 0) {
    const end =
      dateNumber(baseline.today.date) -
      (baseline.today.completions > 0 ? 0 : 1);
    ranges.push({ start: end - baseline.currentStreak + 1, end });
  }
  ranges.sort((a, b) => a.start - b.start);
  const merged: typeof ranges = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.start <= last.end + 1)
      last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return {
    ...baseline,
    studyDay,
    days,
    today: { ...today, progress: total % COMPLETIONS_PER_LEAF },
    totalLeaves: leafCount(total),
    currentStreak: Math.max(
      0,
      ...merged
        .filter(
          (range) => range.start <= todayNumber && range.end >= todayNumber - 1,
        )
        .map((range) => Math.min(range.end, todayNumber) - range.start + 1),
    ),
    longestStreak: Math.max(
      baseline.longestStreak,
      ...merged.map((range) => range.end - range.start + 1),
    ),
  };
}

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
  dates: readonly string[],
  studyDay = baseline.studyDay,
): StudyActivity {
  if (!dates.length && studyDay === baseline.studyDay) return baseline;

  const counter = baseline.today.progress + dates.length;
  const daily = new Map(
    baseline.days.map((day) => [day.date, day.completions]),
  );
  daily.set(baseline.today.date, baseline.today.completions);
  for (const date of dates) daily.set(date, (daily.get(date) ?? 0) + 1);

  const date = studyDay.creditedDate ?? baseline.today.date;
  const todayNumber = dateNumber(date);
  const length = baseline.days.length || 365;
  const start = todayNumber - length + 1;
  const ranges: { start: number; end: number }[] = [];

  // Only the history table needs to know which days earned the leaves.
  // Start the calendar with the completions before its first day.
  let runningTotal = baseline.totalLeaves * COMPLETIONS_PER_LEAF + counter;
  for (const [date, completions] of daily) {
    if (!completions) continue;
    const day = dateNumber(date);
    if (day >= start) runningTotal -= completions;
    ranges.push({ start: day, end: day });
  }
  const days = Array.from({ length }, (_, index) => {
    const date = dateString(start + index);
    const completions = daily.get(date) ?? 0;
    runningTotal += completions;
    return {
      date,
      completions,
      leaves: dailyLeafCount(runningTotal, completions),
    };
  });
  const today = days.at(-1)!;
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
    today: { ...today, progress: counter % COMPLETIONS_PER_LEAF },
    totalLeaves: baseline.totalLeaves + leafCount(counter),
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

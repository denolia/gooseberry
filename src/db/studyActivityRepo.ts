import { sql } from "drizzle-orm";
import { getDb } from "@/db/drizzle";
import { getStudyDay, serializeStudyDay } from "@/db/studyDay";
import {
  COMPLETIONS_PER_LEAF,
  dailyLeafCount,
  leafCount,
  type StudyActivity,
} from "@/lib/review/activity";

export async function getStudyActivityCredit(userId: string, reviewId: string) {
  const result = await getDb()
    .execute(sql`SELECT credited_date::text AS "creditedDate",
    study_time_zone AS "timeZone", completed_at AS "completedAt"
    FROM study_activity WHERE user_id = ${userId} AND review_id = ${reviewId}
      AND NOT EXISTS (SELECT 1 FROM study_review_undo undo WHERE undo.review_id = study_activity.review_id)`);
  return result.rows[0] ?? null;
}

export async function getStudyActivity(
  userId: string,
  now = new Date(),
  range = 365,
  timeZone?: string | null,
): Promise<StudyActivity> {
  const size = Math.max(1, Math.min(365, Math.trunc(range) || 365));
  const day = await getStudyDay(userId, now, timeZone);
  const result = await getDb().execute(sql`
    WITH daily AS (
      SELECT credited_date, count(*)::integer AS completions,
        sum(count(*)) OVER (ORDER BY credited_date) AS running_total
      FROM study_activity WHERE user_id = ${userId}
        AND NOT EXISTS (SELECT 1 FROM study_review_undo undo WHERE undo.review_id = study_activity.review_id)
      GROUP BY credited_date
    ), islands AS (
      SELECT credited_date, credited_date - row_number() OVER (ORDER BY credited_date)::integer AS island
      FROM daily
    ), streaks AS (
      SELECT count(*)::integer AS length, min(credited_date) AS first_day, max(credited_date) AS last_day FROM islands GROUP BY island
    ), summary AS (
      SELECT coalesce((SELECT max(running_total) FROM daily), 0) AS total_completions,
        coalesce(max(length), 0)::integer AS longest_streak,
        coalesce(max(least(last_day, ${day.creditedDate}::date) - first_day + 1)
          FILTER (WHERE first_day <= ${day.creditedDate}::date AND last_day >= ${day.creditedDate}::date - 1), 0)::integer AS current_streak
      FROM streaks
    )
    SELECT calendar.date::date::text AS date, coalesce(daily.completions, 0) AS completions,
      coalesce(daily.running_total, 0) AS running_total, summary.*
    FROM generate_series(${day.creditedDate}::date - (${size}::integer - 1), ${day.creditedDate}::date, interval '1 day') calendar(date)
    LEFT JOIN daily ON daily.credited_date = calendar.date::date CROSS JOIN summary
    ORDER BY calendar.date
  `);
  const rows = result.rows as {
    date: string;
    completions: number;
    running_total: number;
    total_completions: number;
    longest_streak: number;
    current_streak: number;
  }[];
  const days = rows.map((row) => {
    const completions = Number(row.completions);
    const total = Number(row.running_total);
    return {
      date: row.date,
      completions,
      leaves: dailyLeafCount(total, completions),
    };
  });
  const today = days.at(-1)!;
  const total = Number(rows[0].total_completions);
  return {
    studyDay: serializeStudyDay(day, now),
    today: { ...today, progress: total % COMPLETIONS_PER_LEAF },
    totalLeaves: leafCount(total),
    longestStreak: Number(rows[0].longest_streak),
    currentStreak: Number(rows[0].current_streak),
    days,
  };
}

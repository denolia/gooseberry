import { eq } from "drizzle-orm";
import { getDb } from "@/db/drizzle";
import { userPreference } from "@/db/schema";
import type { StudyDay } from "@/lib/review/exposure";
import { isStudyTimeZone } from "@/lib/review/settings";

export type StudyDayContext = {
  startAt: Date;
  nextStartAt: Date;
  timeZone: string;
  creditedDate: string;
};

// Older clients and browsers without a usable zone can still use the profile.
async function savedTimeZone(userId: string) {
  const [preference] = await getDb()
    .select({ timeZone: userPreference.studyTimeZone })
    .from(userPreference)
    .where(eq(userPreference.userId, userId))
    .limit(1);
  return isStudyTimeZone(preference?.timeZone) ? preference.timeZone : "UTC";
}

export async function getStudyDay(
  userId: string,
  now: Date,
  deviceZone?: string | null,
): Promise<StudyDayContext> {
  const timeZone = isStudyTimeZone(deviceZone)
    ? deviceZone
    : await savedTimeZone(userId);
  const today = Temporal.Instant.fromEpochMilliseconds(now.getTime())
    .toZonedDateTimeISO(timeZone)
    .toPlainDate();
  // Resolve each local date separately. Temporal picks the first 02:00 in a
  // fall overlap and moves through a spring gap when the clock skips 02:00.
  const reset = (date: Temporal.PlainDate) =>
    new Date(
      date.toZonedDateTime({ timeZone, plainTime: "02:00" }).epochMilliseconds,
    );
  const boundary = reset(today);
  const beforeReset = now < boundary;
  const date = beforeReset ? today.subtract({ days: 1 }) : today;
  return {
    timeZone,
    startAt: beforeReset ? reset(date) : boundary,
    nextStartAt: beforeReset ? boundary : reset(today.add({ days: 1 })),
    creditedDate: date.toString(),
  };
}

export function serializeStudyDay(day: StudyDayContext, now?: Date): StudyDay {
  return {
    startAt: day.startAt.toISOString(),
    nextStartAt: day.nextStartAt.toISOString(),
    timeZone: day.timeZone,
    creditedDate: day.creditedDate,
    ...(now ? { serverNow: now.toISOString() } : {}),
  };
}

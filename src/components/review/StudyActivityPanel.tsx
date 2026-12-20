"use client";

import { Flame, Leaf } from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/client";
import {
  COMPLETIONS_PER_LEAF,
  type StudyActivity,
} from "@/lib/review/activity";
import { useStudyActivity } from "./useStudyActivity";
import styles from "./StudyActivityPanel.module.css";

export function StudyActivitySummary({
  activity,
  showProgress = true,
}: {
  activity?: StudyActivity;
  showProgress?: boolean;
}) {
  const { t } = useI18n();
  const counterRef = useRef<HTMLSpanElement>(null);
  const date = activity?.today.date;
  const leaves = activity?.totalLeaves;
  const previous = useRef({ date, leaves });
  useEffect(() => {
    const last = previous.current;
    previous.current = { date, leaves };
    if (
      !date ||
      date !== last.date ||
      leaves === undefined ||
      last.leaves === undefined ||
      leaves <= last.leaves
    )
      return;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const animation = counterRef.current?.animate?.(
      reducedMotion
        ? [{ opacity: 1 }, { opacity: 0.7 }, { opacity: 1 }]
        : [
            { transform: "scale(1) rotate(0deg)" },
            { transform: "scale(1.12) rotate(-4deg)", offset: 0.35 },
            { transform: "scale(1) rotate(0deg)" },
          ],
      { duration: reducedMotion ? 240 : 480, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [date, leaves]);
  const leafLabel = activity
    ? t("studyActivity.totalLeaves", { count: activity.totalLeaves })
    : t("studyActivity.loading");
  const streakLabel = activity
    ? t("studyActivity.streak", { count: activity.currentStreak })
    : t("studyActivity.loading");
  const progress = activity?.today.progress ?? 0;
  // Remount only the fill on a new leaf/day, avoiding a backwards drain.
  const progressCycle = activity
    ? `${date}:${activity.today.leaves}`
    : "loading";
  return (
    <section
      className={`${styles.summary} ${showProgress ? "" : styles.countersOnly}`}
      aria-label={t("studyActivity.summary")}
      aria-busy={!activity}
    >
      {showProgress && (
        <div className={styles.leafProgress}>
          <span className={styles.fraction} aria-hidden="true">
            <strong>{activity ? progress : "—"}</strong>
            <span>/ {COMPLETIONS_PER_LEAF}</span>
          </span>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={COMPLETIONS_PER_LEAF}
            aria-valuenow={activity ? progress : undefined}
            aria-label={t("studyActivity.nextLeaf")}
            aria-valuetext={
              activity
                ? t("studyActivity.progress", {
                    count: activity.today.completions,
                    progress,
                  })
                : t("studyActivity.loading")
            }
          >
            <span
              key={progressCycle}
              className={styles.progressFill}
              style={{
                transform: `scaleX(${progress / COMPLETIONS_PER_LEAF})`,
              }}
            />
          </div>
        </div>
      )}
      <span
        ref={counterRef}
        className={styles.leafCounter}
        role="img"
        aria-label={leafLabel}
        title={leafLabel}
      >
        <Leaf size={28} aria-hidden="true" />
        <strong aria-hidden="true">{leaves ?? "—"}</strong>
      </span>
      <span
        className={styles.streakCounter}
        role="img"
        aria-label={streakLabel}
        title={streakLabel}
      >
        <Flame size={28} aria-hidden="true" />
        <strong aria-hidden="true">{activity?.currentStreak ?? "—"}</strong>
      </span>
    </section>
  );
}

export function StudyActivityCounters() {
  const { t } = useI18n();
  const query = useStudyActivity();
  return (
    <div className={styles.counters}>
      {(query.data || !query.isError) && (
        <StudyActivitySummary activity={query.data} showProgress={false} />
      )}
      {query.isError && (
        <div className={styles.counterError}>
          <p role="status">
            {t(
              query.data ? "studyActivity.stale" : "studyActivity.unavailable",
            )}
          </p>
          <button type="button" onClick={() => void query.refetch()}>
            {t("reviewSession.retry")}
          </button>
        </div>
      )}
    </div>
  );
}

function StudyActivityCalendar({ days }: { days: StudyActivity["days"] }) {
  const { t, locale } = useI18n();
  if (!days.length) return null;

  // Study dates are already credited to a calendar day. Keep them independent
  // of the viewer's time zone, including when a week crosses a DST change.
  const month = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  });
  const weekday = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  });
  // Convert Sunday-first getUTCDay() to Monday = 0 through Sunday = 6.
  const offset = (new Date(days[0].date).getUTCDay() + 6) % 7;
  const weekFor = (index: number) => Math.floor((offset + index) / 7);
  const weekCount = weekFor(days.length - 1) + 1;
  const months = days.flatMap(({ date }, index) =>
    index === 0 || date.endsWith("-01") ? [{ date, week: weekFor(index) }] : [],
  );

  return (
    <div
      className={styles.calendarScroll}
      role="group"
      aria-label={t("studyActivity.history")}
      tabIndex={0}
    >
      <div className={styles.calendar} aria-hidden="true">
        <div className={styles.weekdays}>
          {[0, 2, 4, 6].map((day) => {
            const date = new Date(days[0].date);
            date.setUTCDate(date.getUTCDate() - offset + day);
            return (
              <span key={day} style={{ gridRow: day + 2 }}>
                {weekday.format(date)}
              </span>
            );
          })}
        </div>
        {months.map(({ date, week }, index) => {
          // A partial month at either edge may be too narrow for its label.
          const end = months[index + 1]?.week ?? weekCount;
          if (end - week < 3) return null;
          return (
            <span
              key={date}
              className={styles.month}
              style={{ gridColumn: `${week + 2} / span ${end - week}` }}
            >
              {month.format(new Date(date))}
            </span>
          );
        })}
        {days.map((day, index) => (
          <span
            key={day.date}
            style={{
              gridColumn: weekFor(index) + 2,
              gridRow: ((offset + index) % 7) + 2,
            }}
            title={t("studyActivity.dayCount", {
              date: day.date,
              count: day.completions,
            })}
            data-level={
              day.completions === 0
                ? 0
                : day.completions < 10
                  ? 1
                  : day.completions < 20
                    ? 2
                    : day.completions < 40
                      ? 3
                      : 4
            }
          />
        ))}
      </div>
    </div>
  );
}

export function StudyActivityPanel() {
  const { t } = useI18n();
  const query = useStudyActivity();
  if (!query.data)
    return (
      <section className={styles.panel} aria-label={t("studyActivity.history")}>
        <p role="status">
          {t(
            query.isError
              ? "studyActivity.unavailable"
              : "studyActivity.loading",
          )}
        </p>
        {query.isError && (
          <button type="button" onClick={() => void query.refetch()}>
            {t("reviewSession.retry")}
          </button>
        )}
      </section>
    );
  const activity = query.data;
  return (
    <section className={styles.panel} aria-labelledby="study-history-heading">
      <div className={styles.panelSummary}>
        <StudyActivitySummary activity={activity} />
      </div>
      {query.isError && <p role="status">{t("studyActivity.stale")}</p>}
      <div className={styles.history}>
        <h2 id="study-history-heading">{t("studyActivity.history")}</h2>
        <p>
          {t("studyActivity.lifetime", {
            leaves: activity.totalLeaves,
            days: activity.longestStreak,
          })}
        </p>
        <p className={styles.help}>
          {t("studyActivity.dayPolicy", { zone: activity.studyDay.timeZone })}
        </p>
        <StudyActivityCalendar days={activity.days} />
        <details className={styles.dayList}>
          <summary>{t("studyActivity.dailyList")}</summary>
          <div className={styles.tableScroll} tabIndex={0}>
            <table>
              <caption>{t("studyActivity.history")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("studyActivity.date")}</th>
                  <th scope="col">{t("studyActivity.completions")}</th>
                  <th scope="col">{t("studyActivity.leaves")}</th>
                </tr>
              </thead>
              <tbody>
                {[...activity.days].reverse().map((day) => (
                  <tr key={day.date}>
                    <th scope="row">
                      <time dateTime={day.date}>{day.date}</time>
                    </th>
                    <td>{day.completions}</td>
                    <td>{day.leaves}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}

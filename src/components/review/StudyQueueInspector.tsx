import { memo } from "react";
import { useI18n } from "@/i18n/client";
import type { Translate } from "@/i18n/messages";
import type { StudyDay } from "@/lib/review/exposure";
import { FsrsCardState } from "@/lib/review/model";
import { isExposureSensitive } from "@/lib/review/policy";
import type { StudyFilter, StudyScope } from "@/lib/review/scope";
import { REVIEW_STATE_MESSAGES } from "@/lib/review/stats";
import { getStudyCardTemplate } from "@/lib/review/templates";
import { exerciseFieldLanguage } from "./exercises";
import type { ReviewCard } from "./ReviewSession";
import styles from "./StudyQueueInspector.module.css";

type InspectorProps = {
  cards: readonly ReviewCard[];
  scope: StudyScope;
  filter: StudyFilter;
  studyDay: StudyDay | null;
  loading: boolean;
  nextDueAt: string | null;
  exposureDeferredCount: number;
  allowanceBlockedCount: number;
};

function availabilityReason(
  { state }: ReviewCard,
  t: Translate,
  date: Intl.DateTimeFormat,
) {
  // A New card's initial timestamp is not a scheduled repetition.
  if (state.state === FsrsCardState.New) return t("studyQueue.unstudied");
  if (!state.dueAt) return t("wordSetManager.dueNow");
  const time = date.format(new Date(state.dueAt));
  switch (state.state) {
    case FsrsCardState.Learning:
      return t("studyQueue.learningStep", { time });
    case FsrsCardState.Relearning:
      return t("studyQueue.retry", { time });
    case FsrsCardState.Review:
      return t("studyQueue.interval", { time });
  }
}

function positionReason(card: ReviewCard, index: number) {
  if (index === 0) return "studyQueue.pinned";
  if (card.resuming) return "studyQueue.resumed";
  return card.state.state === FsrsCardState.New
    ? "studyQueue.newOrder"
    : "studyQueue.dueOrder";
}

function StudyQueueInspector({
  cards,
  scope,
  filter,
  studyDay,
  loading,
  nextDueAt,
  exposureDeferredCount,
  allowanceBlockedCount,
}: InspectorProps) {
  const { t, locale } = useI18n();
  const timeZone = studyDay?.timeZone ?? "UTC";
  const short = new Intl.DateTimeFormat(locale, {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const full = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "medium",
  });
  const group = cards.find((card) => card.group)?.group;
  const multiple = scope.kind === "all" || scope.setIds.length > 1;

  return (
    <aside
      id="study-queue"
      className={styles.inspector}
      aria-label={t("studyQueue.title")}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <h2>{t("studyQueue.title")}</h2>
        <span>{t("studyQueue.loaded", { count: cards.length })}</span>
      </header>
      <p className={styles.meta}>
        {scope.kind === "all"
          ? t("studyScope.allSets")
          : scope.setIds.length === 1 && cards.length
            ? cards[0].wordSetName
            : t("studyScope.setCount", { count: scope.setIds.length })}
        {" · "}
        {t(filter === "due_only" ? "studyScope.dueOnly" : "studyQueue.all")}
        {" · "}
        {timeZone}
      </p>
      {group && (
        <p>
          {group.previous && <>{t("studyQueue.earlierWords")} · </>}
          {t("studyQueue.group", { number: group.number, total: group.total })}
          {" · "}
          {group.firstWord === group.lastWord
            ? t("studyQueue.word", { number: group.firstWord })
            : t("studyQueue.words", {
                first: group.firstWord,
                last: group.lastWord,
              })}
        </p>
      )}
      {cards.length === 0 && (
        <p role="status">
          {loading
            ? t("reviewSession.loadingReview")
            : t(
                filter === "due_only"
                  ? "studyScope.noDue"
                  : "reviewSession.sessionComplete",
              )}
        </p>
      )}
      <ol aria-busy={loading}>
        {cards.map((card, index) => {
          const { state, dueAt, lastReviewAt } = card.state;
          const isNew = state === FsrsCardState.New;
          const template = getStudyCardTemplate(card.templateKey);
          const direction = [template.promptField, template.answerField]
            .map((field) =>
              exerciseFieldLanguage(field, card.sourceLang, card.targetLang),
            )
            .join(" → ")
            .toUpperCase();
          return (
            <li key={card.id} aria-current={index === 0 ? "step" : undefined}>
              <details>
                <summary>
                  <span className={styles.position}>{index + 1}</span>
                  <strong lang={card.sourceLang} dir="auto">
                    {card.original}
                  </strong>
                  <span className={styles.type}>{t(template.labelKey)}</span>
                  <span className={styles.reason}>
                    <b>{t(REVIEW_STATE_MESSAGES[state])}</b>
                    {" · "}
                    {availabilityReason(card, t, short)}
                  </span>
                  {multiple && (
                    <span className={styles.set}>{card.wordSetName}</span>
                  )}
                  {card.resuming && (
                    <b className={styles.priority}>{t("studyQueue.undo")}</b>
                  )}
                </summary>
                <div className={styles.details}>
                  <p>{direction}</p>
                  <p>{t(positionReason(card, index))}</p>
                  <p>
                    {t(
                      isExposureSensitive(card.templateKey, state)
                        ? "studyQueue.once"
                        : "studyQueue.repeat",
                    )}
                  </p>
                  {!isNew && lastReviewAt && (
                    <p>
                      {t("studyQueue.previous", {
                        time: full.format(new Date(lastReviewAt)),
                      })}
                    </p>
                  )}
                  {!isNew && dueAt && (
                    <p>
                      {t("studyQueue.due", {
                        time: full.format(new Date(dueAt)),
                      })}
                    </p>
                  )}
                  <code>
                    {t("studyQueue.noteId")} {card.wordSetItemId}
                  </code>
                  <code>
                    {t("studyQueue.cardId")} {card.id}
                  </code>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
      <footer>
        {nextDueAt && (
          <p>
            {t("studyQueue.upcoming", {
              time: short.format(new Date(nextDueAt)),
            })}
          </p>
        )}
        {(exposureDeferredCount > 0 || allowanceBlockedCount > 0) && (
          <>
            <p>{t("studyQueue.lastFetch")}</p>
            {exposureDeferredCount > 0 && (
              <p>
                {t("studyQueue.deferred", { count: exposureDeferredCount })}
              </p>
            )}
            {allowanceBlockedCount > 0 && (
              <p>{t("studyQueue.blocked", { count: allowanceBlockedCount })}</p>
            )}
            {studyDay && (
              <p>
                {t("studyQueue.reset", {
                  time: short.format(new Date(studyDay.nextStartAt)),
                })}
              </p>
            )}
          </>
        )}
      </footer>
    </aside>
  );
}

// Typing or revealing an answer doesn't change the queue.
export default memo(StudyQueueInspector);

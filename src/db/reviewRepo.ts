import { getApplicableStudyCardTemplateKeys } from "@/lib/review/templates";
import { studyContent, type StudyContent } from "@/lib/vocabulary/studyFields";
import type { VocabularyNote } from "@/lib/vocabulary/note";
import { MessageError } from "@/i18n/errors";
import { getDb } from "@/db/drizzle";
import {
  fsrsCardState,
  reviewEvent,
  studyReviewUndo,
  studyExposure,
  studyCard,
  studyCardImportBaseline,
  wordSet,
  wordSetItem,
} from "@/db/schema";
import { and, asc, eq, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import {
  applyReview,
  createInitialFsrsState,
  deserializeFsrsState,
  FSRS_SCHEDULER_VERSION,
  replayReviewHistory,
  type FsrsStateProjection,
  type SerializedFsrsStateProjection,
} from "@/lib/review/fsrs";
import {
  FsrsCardState,
  ReviewRatingSchema,
  type FsrsCardStateValue,
  type ReviewRatingValue,
} from "@/lib/review/model";
import {
  eligibleStudyCardCondition,
  availableStudyCardCondition,
} from "@/db/studyCardRepo";
import {
  isExposureSensitive,
  NEW_WORD_GROUP_SIZE,
  STUDY_CARD_INTRODUCTION_ORDER,
  type NewWordGroup,
} from "@/lib/review/policy";
import { ensureReviewProjections } from "@/db/reviewProjectionRepo";
import {
  lockStudyNote,
  cancelReviewIfUnchanged,
  writeCardStateIfUnchanged,
  createReplacementPresentation,
} from "@/db/reviewWriteQueries";
import {
  studyQueueWords,
  studyWordAvailabilityCondition,
} from "@/db/studyAllowance";
import { getStudyDay, type StudyDayContext } from "@/db/studyDay";
import {
  effectiveReviewDueAt,
  exposureSensitiveCardCondition,
  firstSensitiveStudyCardCondition,
  studyExposureAllowedCondition,
} from "@/db/studyExposurePolicy";
import {
  consumeStudyExposure,
  getStudyExposure,
  persistStudyExposure,
  touchStudyExposure,
  type StudyExposure,
} from "@/db/studyExposureRepo";
import type { RatingPreview } from "@/lib/review/fsrs";
import {
  studyFilterCondition,
  studySetCondition,
  studySetSelection,
} from "@/db/studyScope";
import type { StudyFilter, StudyScope } from "@/lib/review/scope";

const MAX_REVIEW_WRITE_ATTEMPTS = 3;

export class ReviewCardNotFoundError extends MessageError {}
export class ReviewCardNotDueError extends MessageError {}
export class ReviewWriteConflictError extends MessageError {}
export class ReviewUndoneError extends ReviewWriteConflictError {}
export class ReviewWordSeenTodayError extends ReviewCardNotDueError {}

export type DueReviewCard = StudyContent & {
  group?: NewWordGroup;
  id: string;
  wordSetItemId: string;
  wordSetId: string;
  wordSetName: string;
  sourceLang: string;
  targetLang: string;
  templateKey: string;
  original: string;
  translation: string;
  state: FsrsStateProjection;
  revision: number | null;
};

type ReviewCardRow = Omit<
  DueReviewCard,
  "state" | "revision" | keyof StudyContent
> &
  Pick<
    VocabularyNote,
    "contentKind" | "examplePairs" | "studyExampleIndex" | "wordDetails"
  > & {
    introducedAt: Date;
    baseline: SerializedFsrsStateProjection | null;
    allowanceAllowed: boolean;
    lastExposedAt: Date | null;
    isSuspended: boolean;
    buriedUntil: Date | null;
    projection: {
      dueAt: Date;
      stability: number;
      difficulty: number;
      elapsedDays: number;
      scheduledDays: number;
      learningSteps: number;
      reps: number;
      lapses: number;
      state: number;
      lastReviewAt: Date | null;
      schedulerVersion: string;
      revision: number;
    } | null;
  };

export async function getNextDueReviewCard(input: {
  userId: string;
  wordSetId?: string;
  scope?: StudyScope;
  filter?: StudyFilter;
  now: Date;
}): Promise<DueReviewCard | null> {
  const [card] = await getDueReviewCards({ ...input, limit: 1 });
  return card ?? null;
}

type ReviewQueueInput = {
  userId: string;
  wordSetId?: string;
  scope?: StudyScope;
  filter?: StudyFilter;
  now: Date;
  limit: number;
  excludedStudyCardIds?: string[];
  skippedStudyCardIds?: string[];
  studyDay?: StudyDayContext;
};

export async function getDueReviewCards(
  input: ReviewQueueInput,
): Promise<DueReviewCard[]> {
  const selection = studySetSelection(input);
  await ensureReviewProjections(input.userId, selection);
  const day = input.studyDay ?? (await getStudyDay(input.userId, input.now));

  const ranked = rankStudyCandidates(input, day);
  const rows = await baseCardQuery(input.userId, { ranked })
    .innerJoin(ranked, eq(ranked.id, studyCard.id))
    .where(
      and(
        // A buffered card still belongs to the active group. Excluding the entire
        // buffer must not make the next three words available early.
        or(
          sql`${fsrsCardState.state} <> ${FsrsCardState.New}`,
          eq(ranked.rank, 1),
        ),
        input.excludedStudyCardIds?.length
          ? notInArray(studyCard.id, input.excludedStudyCardIds)
          : undefined,
      ),
    )
    .orderBy(
      sql`CASE WHEN ${fsrsCardState.state} <> ${FsrsCardState.New} THEN ${fsrsCardState.dueAt} END ASC NULLS LAST`,
      exerciseIntroductionOrder(),
      asc(ranked.wordNumber),
      asc(studyCard.id),
    )
    .limit(Math.max(1, Math.min(input.limit, 50)));

  return rows.map((row) => {
    const card = toDueReviewCard(row);
    if (
      card.state.state === FsrsCardState.New &&
      row.wordNumber &&
      row.wordCount
    ) {
      const number = Math.ceil(row.wordNumber / NEW_WORD_GROUP_SIZE);
      card.group = {
        number,
        total: Math.ceil(row.wordCount / NEW_WORD_GROUP_SIZE),
        firstWord: (number - 1) * NEW_WORD_GROUP_SIZE + 1,
        lastWord: Math.min(number * NEW_WORD_GROUP_SIZE, row.wordCount),
        previous: !!row.previous,
      };
    }
    return card;
  });
}

function rankStudyCandidates(input: ReviewQueueInput, day: StudyDayContext) {
  const db = getDb();
  return db.$with("ranked_study_candidates").as(
    db
      .select({
        id: studyCard.id,
        wordNumber: sql<number>`queue_word.word_number`.as("word_number"),
        wordCount: sql<number>`queue_word.word_count`.as("word_count"),
        previous: sql<boolean>`queue_word.previous`.as("previous"),
        // Rank only groups with available exercises. Scheduled cards never
        // influence which new group comes first.
        rank: sql<number>`dense_rank() OVER (
          PARTITION BY coalesce(${fsrsCardState.state}, 0) = ${FsrsCardState.New}
          ORDER BY queue_word.previous, (queue_word.word_number - 1) / ${NEW_WORD_GROUP_SIZE}::integer
        )`.as("candidate_rank"),
      })
      .from(studyCard)
      .innerJoin(wordSetItem, eq(wordSetItem.id, studyCard.wordSetItemId))
      .innerJoin(
        sql`(${studyQueueWords(input, day)}) queue_word`,
        sql`queue_word.id = ${wordSetItem.id}`,
      )
      .leftJoin(
        fsrsCardState,
        and(
          eq(fsrsCardState.studyCardId, studyCard.id),
          eq(fsrsCardState.userId, input.userId),
        ),
      )
      .where(
        and(
          studyFilterCondition(input.filter),
          eligibleStudyCardCondition(),
          availableStudyCardCondition(input.now),
          studyExposureAllowedCondition(day),
          firstSensitiveStudyCardCondition(input.userId, input.now),
          or(
            isNull(fsrsCardState.studyCardId),
            lte(fsrsCardState.dueAt, input.now),
          ),
          // Ignored failures, unlike prefetched cards, cannot hold a group open.
          input.skippedStudyCardIds?.length
            ? notInArray(studyCard.id, input.skippedStudyCardIds)
            : undefined,
        ),
      ),
  );
}

export async function getNextScheduledReviewAt(input: {
  userId: string;
  wordSetId?: string;
  scope?: StudyScope;
  filter?: StudyFilter;
  now: Date;
  studyDay?: StudyDayContext;
}): Promise<Date | null> {
  return (await getReviewQueueTiming(input)).nextDueAt;
}

export async function getReviewQueueTiming(input: {
  userId: string;
  wordSetId?: string;
  scope?: StudyScope;
  filter?: StudyFilter;
  now: Date;
  studyDay?: StudyDayContext;
}): Promise<{
  nextDueAt: Date | null;
  exposureDeferredCount: number;
  allowanceBlockedCount: number;
}> {
  const day = input.studyDay ?? (await getStudyDay(input.userId, input.now));
  const effectiveDue = effectiveReviewDueAt(day);
  const [row] = await getDb()
    .select({
      nextDueAt:
        sql<Date | null>`min(${effectiveDue}) FILTER (WHERE ${fsrsCardState.state} <> ${FsrsCardState.New} AND ${effectiveDue} > ${input.now})`.mapWith(
          fsrsCardState.dueAt,
        ),
      exposureDeferredCount: sql<number>`count(*) FILTER (WHERE
        ${exposureSensitiveCardCondition()} AND ${wordSetItem.lastExposedAt} >= ${day.startAt}
        AND ${fsrsCardState.dueAt} <= ${input.now}
        AND (${studyCard.buriedUntil} IS NULL OR ${studyCard.buriedUntil} <= ${input.now})
      )`.mapWith(Number),
      allowanceBlockedCount:
        sql<number>`count(DISTINCT ${wordSetItem.id}) FILTER (WHERE
        coalesce(${fsrsCardState.state}, 0) = 0
        AND ${studyFilterCondition(input.filter)}
        AND (${fsrsCardState.dueAt} IS NULL OR ${fsrsCardState.dueAt} <= ${input.now})
        AND (${studyCard.buriedUntil} IS NULL OR ${studyCard.buriedUntil} <= ${input.now})
        AND ${studyCard.templateKey} = 'recognition'
        AND NOT (${studyWordAvailabilityCondition(input, day)})
      )`.mapWith(Number),
    })
    .from(studyCard)
    .innerJoin(wordSetItem, eq(wordSetItem.id, studyCard.wordSetItemId))
    .innerJoin(wordSet, eq(wordSet.id, wordSetItem.wordSetId))
    .leftJoin(
      fsrsCardState,
      and(
        eq(fsrsCardState.studyCardId, studyCard.id),
        eq(fsrsCardState.userId, input.userId),
      ),
    )
    .where(
      and(
        eq(wordSet.userId, input.userId),
        studySetCondition(studySetSelection(input)),
        eligibleStudyCardCondition(),
        eq(studyCard.isSuspended, false),
      ),
    );
  return {
    nextDueAt: row?.nextDueAt ?? null,
    exposureDeferredCount: row?.exposureDeferredCount ?? 0,
    allowanceBlockedCount: row?.allowanceBlockedCount ?? 0,
  };
}

// Rating previews show actual availability without changing the FSRS result.
export function exposureAwareRatingPreviews(
  templateKey: string,
  ratings: RatingPreview[],
  now: Date,
  day: StudyDayContext,
): RatingPreview[] {
  return ratings.map((preview) =>
    isExposureSensitive(templateKey, preview.state) &&
    preview.dueAt < day.nextStartAt
      ? {
          ...preview,
          dueAt: day.nextStartAt,
          intervalMs: Math.max(0, day.nextStartAt.getTime() - now.getTime()),
        }
      : preview,
  );
}

export async function getRecordedCardAvailableAt(input: {
  userId: string;
  wordSetId: string;
  studyCardId: string;
  state: FsrsStateProjection;
  studyDay: StudyDayContext;
}): Promise<Date> {
  const row = await getOwnedReviewCard(
    input.userId,
    input.wordSetId,
    input.studyCardId,
  );
  if (!row) return input.state.dueAt;
  const policyUntil =
    isExposureSensitive(row.templateKey, input.state.state) &&
    row.lastExposedAt &&
    row.lastExposedAt >= input.studyDay.startAt
      ? input.studyDay.nextStartAt.getTime()
      : 0;
  return new Date(
    Math.max(
      input.state.dueAt.getTime(),
      row.buriedUntil?.getTime() ?? 0,
      policyUntil,
    ),
  );
}

export async function activateReviewCard(input: {
  userId: string;
  wordSetId: string;
  studyCardId: string;
  exposureId: string;
  now: Date;
  studyDay?: StudyDayContext;
}): Promise<{
  card: DueReviewCard;
  exposure: StudyExposure;
  studyDay: StudyDayContext;
}> {
  // Repair only the activated card’s scheduling projection.
  await ensureReviewProjections(
    input.userId,
    input.wordSetId,
    input.studyCardId,
  );
  const day = input.studyDay ?? (await getStudyDay(input.userId, input.now));
  const row = await getOwnedReviewCard(
    input.userId,
    input.wordSetId,
    input.studyCardId,
    { now: input.now, day },
  );
  if (!row) throw new ReviewCardNotFoundError("errors.reviewCardNotFound");
  const card = toDueReviewCard(row);
  const previous = await getStudyExposure(input.userId, input.exposureId);
  if (previous) {
    if (
      previous.studyCardId !== card.id ||
      previous.wordSetItemId !== card.wordSetItemId ||
      previous.reviewEventId
    ) {
      throw new ReviewWriteConflictError(
        "errors.thisPresentationIsNoLongerAvailable",
      );
    }
    if (
      previous.stateBefore !== card.state.state ||
      previous.repsBefore !== card.state.reps
    ) {
      throw new ReviewWriteConflictError(
        "errors.theCardChangedReloadTheExercise",
      );
    }
    if (row.isSuspended || (row.buriedUntil && row.buriedUntil > input.now)) {
      throw new ReviewCardNotDueError("errors.reviewCardIsSuspendedOrBuried");
    }
    await touchStudyExposure(previous, input.now);
    return { card, exposure: previous, studyDay: day };
  }
  if (
    !row.allowanceAllowed ||
    row.isSuspended ||
    (row.buriedUntil && row.buriedUntil > input.now) ||
    card.state.dueAt > input.now
  ) {
    throw new ReviewCardNotDueError("errors.thisExerciseIsNotAvailableYet");
  }
  const receipt = await persistStudyExposure({
    ...input,
    wordSetItemId: card.wordSetItemId,
    day,
    stateBefore: card.state.state,
    repsBefore: card.state.reps,
    cardCondition: and(
      eq(studyCard.id, card.id),
      eq(studyCard.wordSetItemId, wordSetItem.id),
      eq(wordSet.userId, input.userId),
      eq(wordSet.id, input.wordSetId),
      eligibleStudyCardCondition(),
      availableStudyCardCondition(input.now),
      studyWordAvailabilityCondition(input, day),
      or(
        isNull(fsrsCardState.studyCardId),
        lte(fsrsCardState.dueAt, input.now),
      ),
      sql`coalesce(${fsrsCardState.state}, 0) = ${card.state.state}`,
      sql`coalesce(${fsrsCardState.reps}, 0) = ${card.state.reps}`,
    )!,
  });
  if (!receipt) {
    const current = await getOwnedReviewCard(
      input.userId,
      input.wordSetId,
      input.studyCardId,
    );
    if (
      current?.lastExposedAt &&
      current.lastExposedAt >= day.startAt &&
      isExposureSensitive(
        current.templateKey,
        toDueReviewCard(current).state.state,
      )
    ) {
      throw new ReviewWordSeenTodayError(
        "errors.youHaveAlreadySeenThisWordTodayRepetitionsResumeAfter2",
      );
    }
    throw new ReviewCardNotDueError(
      "errors.thisExerciseChangedReloadTheNextExercise",
    );
  }
  if (receipt.studyCardId !== card.id || receipt.reviewEventId) {
    throw new ReviewWriteConflictError(
      "errors.thisPresentationIsNoLongerAvailable",
    );
  }
  return { card, exposure: receipt, studyDay: day };
}

function exerciseIntroductionOrder() {
  return sql`CASE ${studyCard.templateKey} ${sql.join(
    STUDY_CARD_INTRODUCTION_ORDER.map(
      (key, index) => sql`WHEN ${key} THEN ${index}::integer`,
    ),
    sql` `,
  )} ELSE ${STUDY_CARD_INTRODUCTION_ORDER.length}::integer END`;
}

async function assertReviewNotUndone(input: {
  reviewEventId: string;
  exposureId: string;
}) {
  const result = await getDb().execute(sql`SELECT 1 FROM study_review_undo
    WHERE review_id = ${input.reviewEventId} OR exposure_id = ${input.exposureId ?? null} LIMIT 1`);
  if (result.rows?.length)
    throw new ReviewUndoneError("errors.reviewWasUndone");
}

type UndoReviewInput = {
  userId: string;
  wordSetId: string;
  studyCardId: string;
  reviewEventId: string;
  sessionId: string;
  exposureId: string;
  replacementExposureId: string;
  rating: ReviewRatingValue;
  reviewedAt: Date;
  now: Date;
  studyDay?: StudyDayContext;
};

// The UUID-keyed tombstone is deliberately written even when the grade has not
// arrived yet. Both writes lock the note and check cancellation inside the batch.
export async function undoReview(input: UndoReviewInput) {
  const db = getDb();
  const day = input.studyDay ?? (await getStudyDay(input.userId, input.now));
  const previousUndo = async () => {
    const [entry] = await db
      .select()
      .from(studyReviewUndo)
      .where(eq(studyReviewUndo.reviewId, input.reviewEventId))
      .limit(1);
    if (
      entry &&
      (entry.userId !== input.userId ||
        entry.studyCardId !== input.studyCardId ||
        entry.sessionId !== input.sessionId ||
        entry.exposureId !== input.exposureId ||
        entry.rating !== input.rating ||
        entry.reviewedAt.getTime() !== input.reviewedAt.getTime())
    ) {
      throw new ReviewWriteConflictError("errors.couldNotUndoChangedReview");
    }
    return entry;
  };
  const result = async (replacementExposureId: string) => {
    const row = await getOwnedReviewCard(
      input.userId,
      input.wordSetId,
      input.studyCardId,
      { now: input.now, day, includeIneligible: true },
    );
    if (!row) throw new ReviewCardNotFoundError("errors.reviewCardNotFound");
    const [exposure] = await db
      .select()
      .from(studyExposure)
      .where(
        and(
          eq(studyExposure.id, replacementExposureId),
          eq(studyExposure.userId, input.userId),
        ),
      )
      .limit(1);
    const card = toDueReviewCard(row);
    return {
      card,
      exposure,
      resumable:
        getApplicableStudyCardTemplateKeys(card, row.contentKind).some(
          (key) => key === card.templateKey,
        ) &&
        !!exposure &&
        !exposure.reviewEventId &&
        !row.isSuspended &&
        card.state.dueAt <= input.now &&
        (!row.buriedUntil || row.buriedUntil <= input.now) &&
        exposure.stateBefore === card.state.state &&
        exposure.repsBefore === card.state.reps,
      studyDay: day,
    };
  };
  const existing = await previousUndo();
  if (existing) return result(existing.replacementExposureId);

  for (let attempt = 0; attempt < MAX_REVIEW_WRITE_ATTEMPTS; attempt++) {
    await ensureReviewProjections(
      input.userId,
      input.wordSetId,
      input.studyCardId,
    );
    const row = await getOwnedReviewCard(
      input.userId,
      input.wordSetId,
      input.studyCardId,
      { now: input.now, day, includeIneligible: true },
    );
    if (!row) throw new ReviewCardNotFoundError("errors.reviewCardNotFound");
    if (row.isSuspended || (row.buriedUntil && row.buriedUntil > input.now))
      throw new ReviewWriteConflictError("errors.couldNotUndoChangedReview");
    const [target] = await db
      .select()
      .from(reviewEvent)
      .where(eq(reviewEvent.id, input.reviewEventId))
      .limit(1);
    if (
      target &&
      (target.userId !== input.userId ||
        target.studyCardId !== input.studyCardId ||
        target.source !== "gooseberry" ||
        target.rating !== input.rating ||
        target.reviewedAt.getTime() !== input.reviewedAt.getTime() ||
        target.sourceMetadata?.sessionId !== input.sessionId ||
        target.sourceMetadata?.exposureId !== input.exposureId)
    ) {
      throw new ReviewWriteConflictError("errors.couldNotUndoChangedReview");
    }
    if (!target) {
      const card = toDueReviewCard(row);
      const permission = await getStudyExposure(input.userId, input.exposureId);
      if (
        !permission &&
        (!row.allowanceAllowed ||
          card.state.dueAt > input.now ||
          !getApplicableStudyCardTemplateKeys(card, row.contentKind).some(
            (key) => key === row.templateKey,
          ))
      )
        throw new ReviewWriteConflictError("errors.couldNotUndoChangedReview");
    }
    const history = await db
      .select({
        id: reviewEvent.id,
        rating: reviewEvent.rating,
        reviewedAt: reviewEvent.reviewedAt,
        sequence: reviewEvent.sequence,
      })
      .from(reviewEvent)
      .where(
        and(
          eq(reviewEvent.userId, input.userId),
          eq(reviewEvent.studyCardId, input.studyCardId),
          eq(reviewEvent.source, "gooseberry"),
          sql`${reviewEvent.id} <> ${input.reviewEventId}`,
          sql`NOT EXISTS (SELECT 1 FROM study_review_undo undo WHERE undo.review_id = ${reviewEvent.id})`,
        ),
      )
      .orderBy(asc(reviewEvent.reviewedAt), asc(reviewEvent.sequence));
    const state = replayReviewHistory(
      row.introducedAt,
      history.map((event) => ({
        ...event,
        rating: ReviewRatingSchema.parse(event.rating),
      })),
      row.baseline ? deserializeFsrsState(row.baseline) : null,
    );
    const undoWrite = {
      ...input,
      wordSetItemId: row.wordSetItemId,
      targetReview: target,
      currentState: toDueReviewCard(row).state,
      state,
      day,
      expectedRevision: row.projection?.revision ?? null,
      lastReviewEventId: history.at(-1)?.id ?? null,
      rebuildMissingProjection: true,
    };
    try {
      await db.batch([
        db.execute(lockStudyNote(undoWrite.wordSetItemId)),
        db.execute(cancelReviewIfUnchanged(undoWrite)),
        db.execute(writeCardStateIfUnchanged(undoWrite)),
        db.execute(createReplacementPresentation(undoWrite)),
      ]);
      return result(input.replacementExposureId);
    } catch (error) {
      const completed = await previousUndo();
      if (completed) return result(completed.replacementExposureId);
      if (!isRevisionConflict(error)) throw error;
    }
  }
  throw new ReviewWriteConflictError("errors.couldNotUndoChangedReview");
}

export async function recordReview(input: {
  userId: string;
  wordSetId: string;
  studyCardId: string;
  reviewEventId: string;
  rating: ReviewRatingValue;
  reviewedAt: Date;
  durationMs?: number;
  exposureId: string;
  now?: Date;
  studyDay?: StudyDayContext;
  sessionId?: string;
}): Promise<FsrsStateProjection> {
  await assertReviewNotUndone(input);
  const recordedState = await getRecordedReviewState(input);
  if (recordedState) return recordedState;
  const now = input.now ?? input.reviewedAt;
  // Existing UUID retries above remain valid indefinitely, including rollover.
  // New writes allow delayed delivery, but never trust arbitrary client clocks.
  const skew = input.reviewedAt.getTime() - now.getTime();
  if (!Number.isFinite(skew) || skew > 5 * 60_000 || skew < -24 * 60 * 60_000) {
    throw new ReviewCardNotDueError("errors.reviewTimestampOutsideWindow");
  }
  const activityDay = input.studyDay ?? (await getStudyDay(input.userId, now));

  for (let attempt = 0; attempt < MAX_REVIEW_WRITE_ATTEMPTS; attempt += 1) {
    const row = await getOwnedReviewCard(
      input.userId,
      input.wordSetId,
      input.studyCardId,
    );
    if (!row) throw new ReviewCardNotFoundError("errors.reviewCardNotFound");
    if (
      row.isSuspended ||
      (row.buriedUntil && row.buriedUntil > input.reviewedAt)
    ) {
      throw new ReviewCardNotDueError("errors.reviewCardIsSuspendedOrBuried");
    }

    let currentState = row.projection
      ? projectionFromRow(row.projection)
      : row.baseline
        ? deserializeFsrsState(row.baseline)
        : createInitialFsrsState(row.introducedAt);

    if (
      !row.projection ||
      row.projection.schedulerVersion !== FSRS_SCHEDULER_VERSION
    ) {
      currentState = await rebuildCardState(
        input.userId,
        input.studyCardId,
        row.introducedAt,
        row.baseline,
      );
    }

    let permission = await getStudyExposure(input.userId, input.exposureId);
    if (!permission && input.exposureId) {
      // A rating may arrive before its best-effort display request. Create the
      // same presentation receipt here without waiting for that marker write.
      permission = await persistStudyExposure({
        ...input,
        now,
        wordSetItemId: row.wordSetItemId,
        day: activityDay,
        stateBefore: currentState.state,
        repsBefore: currentState.reps,
        enforceExposureGate: false,
        cardCondition: and(
          eq(studyCard.id, input.studyCardId),
          eq(studyCard.wordSetItemId, wordSetItem.id),
          eq(wordSet.userId, input.userId),
          eq(wordSet.id, input.wordSetId),
          eligibleStudyCardCondition(),
          availableStudyCardCondition(now),
          studyWordAvailabilityCondition({ ...input, now }, activityDay),
          row.projection
            ? eq(fsrsCardState.revision, row.projection.revision)
            : isNull(fsrsCardState.studyCardId),
        )!,
      });
    }
    if (
      !permission ||
      permission.studyCardId !== input.studyCardId ||
      permission.wordSetItemId !== row.wordSetItemId
    ) {
      throw new ReviewCardNotDueError(
        "errors.openThisExerciseBeforeSavingItsRating",
      );
    }
    if (
      permission.reviewEventId ||
      permission.stateBefore !== currentState.state ||
      permission.repsBefore !== currentState.reps
    ) {
      // Another retry may have committed after the initial idempotency read.
      const alreadyRecorded = await getRecordedReviewState(input);
      if (alreadyRecorded) return alreadyRecorded;
      throw new ReviewWriteConflictError(
        "errors.theCardChangedReloadTheExercise",
      );
    }
    if (currentState.dueAt.getTime() > input.reviewedAt.getTime()) {
      throw new ReviewCardNotDueError("errors.reviewCardIsNotDueYet");
    }

    const nextState = applyReview(currentState, input.rating, input.reviewedAt);

    try {
      await persistReview({
        ...input,
        exposureId: permission.id,
        exposedAt: input.now ?? input.reviewedAt,
        expectedRevision: row.projection?.revision ?? null,
        nextState,
        activityDay,
        templateKey: row.templateKey,
        wordSetItemId: row.wordSetItemId,
        wordSetId: row.wordSetId,
      });
      return nextState;
    } catch (error) {
      await assertReviewNotUndone(input);
      const alreadyRecorded = await getRecordedReviewState(input);
      if (alreadyRecorded) return alreadyRecorded;
      if (!isRevisionConflict(error)) throw error;
    }
  }

  throw new ReviewWriteConflictError(
    "errors.theCardChangedWhileTheReviewWasBeingRecorded",
  );
}

async function getRecordedReviewState(input: {
  userId: string;
  wordSetId: string;
  studyCardId: string;
  reviewEventId: string;
  rating: ReviewRatingValue;
  reviewedAt: Date;
}): Promise<FsrsStateProjection | null> {
  const [row] = await getDb()
    .select({
      studyCardId: reviewEvent.studyCardId,
      rating: reviewEvent.rating,
      reviewedAt: reviewEvent.reviewedAt,
      introducedAt: studyCard.createdAt,
      baseline: studyCardImportBaseline.baselineState,
      projection: {
        dueAt: fsrsCardState.dueAt,
        stability: fsrsCardState.stability,
        difficulty: fsrsCardState.difficulty,
        elapsedDays: fsrsCardState.elapsedDays,
        scheduledDays: fsrsCardState.scheduledDays,
        learningSteps: fsrsCardState.learningSteps,
        reps: fsrsCardState.reps,
        lapses: fsrsCardState.lapses,
        state: fsrsCardState.state,
        lastReviewAt: fsrsCardState.lastReviewAt,
        schedulerVersion: fsrsCardState.schedulerVersion,
        revision: fsrsCardState.revision,
      },
    })
    .from(reviewEvent)
    .innerJoin(studyCard, eq(studyCard.id, reviewEvent.studyCardId))
    .innerJoin(wordSetItem, eq(wordSetItem.id, studyCard.wordSetItemId))
    .innerJoin(wordSet, eq(wordSet.id, wordSetItem.wordSetId))
    .leftJoin(
      studyCardImportBaseline,
      and(
        eq(studyCardImportBaseline.userId, input.userId),
        eq(studyCardImportBaseline.studyCardId, reviewEvent.studyCardId),
      ),
    )
    .leftJoin(
      fsrsCardState,
      and(
        eq(fsrsCardState.userId, input.userId),
        eq(fsrsCardState.studyCardId, reviewEvent.studyCardId),
      ),
    )
    .where(
      and(
        eq(reviewEvent.id, input.reviewEventId),
        eq(reviewEvent.userId, input.userId),
        eq(wordSet.userId, input.userId),
        eq(wordSet.id, input.wordSetId),
      ),
    )
    .limit(1);

  if (!row) return null;
  if (
    row.studyCardId !== input.studyCardId ||
    row.rating !== input.rating ||
    row.reviewedAt.getTime() !== input.reviewedAt.getTime()
  ) {
    throw new ReviewWriteConflictError(
      "errors.theReviewIdWasAlreadyUsedForADifferentReview",
    );
  }

  return row.projection &&
    row.projection.schedulerVersion === FSRS_SCHEDULER_VERSION
    ? projectionFromRow(row.projection)
    : rebuildCardState(
        input.userId,
        input.studyCardId,
        row.introducedAt,
        row.baseline,
      );
}

function baseCardQuery(
  userId: string,
  {
    allowance,
    wordSetId,
    ranked,
  }: {
    allowance?: { now: Date; day: StudyDayContext };
    wordSetId?: string;
    ranked?: ReturnType<typeof rankStudyCandidates>;
  } = {},
) {
  const db = getDb();
  return (ranked ? db.with(ranked) : db)
    .select({
      ...(ranked && {
        wordNumber: ranked.wordNumber,
        wordCount: ranked.wordCount,
        previous: ranked.previous,
      }),
      id: studyCard.id,
      wordSetItemId: wordSetItem.id,
      wordSetId: wordSet.id,
      wordSetName: wordSet.name,
      sourceLang: wordSet.sourceLang,
      targetLang: wordSet.targetLang,
      templateKey: studyCard.templateKey,
      original: wordSetItem.original,
      translation: wordSetItem.translation,
      contentKind: wordSetItem.contentKind,
      wordDetails: wordSetItem.wordDetails,
      examplePairs: wordSetItem.examplePairs,
      studyExampleIndex: wordSetItem.studyExampleIndex,
      introducedAt: studyCard.createdAt,
      baseline: studyCardImportBaseline.baselineState,
      allowanceAllowed: allowance
        ? studyWordAvailabilityCondition(
            { userId, wordSetId, now: allowance.now },
            allowance.day,
          )
        : sql<boolean>`true`,
      lastExposedAt: wordSetItem.lastExposedAt,
      isSuspended: studyCard.isSuspended,
      buriedUntil: studyCard.buriedUntil,
      projection: {
        dueAt: fsrsCardState.dueAt,
        stability: fsrsCardState.stability,
        difficulty: fsrsCardState.difficulty,
        elapsedDays: fsrsCardState.elapsedDays,
        scheduledDays: fsrsCardState.scheduledDays,
        learningSteps: fsrsCardState.learningSteps,
        reps: fsrsCardState.reps,
        lapses: fsrsCardState.lapses,
        state: fsrsCardState.state,
        lastReviewAt: fsrsCardState.lastReviewAt,
        schedulerVersion: fsrsCardState.schedulerVersion,
        revision: fsrsCardState.revision,
      },
    })
    .from(studyCard)
    .innerJoin(wordSetItem, eq(wordSetItem.id, studyCard.wordSetItemId))
    .innerJoin(wordSet, eq(wordSet.id, wordSetItem.wordSetId))
    .leftJoin(
      studyCardImportBaseline,
      and(
        eq(studyCardImportBaseline.studyCardId, studyCard.id),
        eq(studyCardImportBaseline.userId, userId),
      ),
    )
    .leftJoin(
      fsrsCardState,
      and(
        eq(fsrsCardState.studyCardId, studyCard.id),
        eq(fsrsCardState.userId, userId),
      ),
    );
}

async function getOwnedReviewCard(
  userId: string,
  wordSetId: string,
  studyCardId: string,
  options?: { now: Date; day: StudyDayContext; includeIneligible?: boolean },
): Promise<ReviewCardRow | null> {
  const [row] = await baseCardQuery(userId, { allowance: options, wordSetId })
    .where(
      and(
        eq(wordSet.userId, userId),
        eq(wordSet.id, wordSetId),
        eq(studyCard.id, studyCardId),
        options?.includeIneligible ? undefined : eligibleStudyCardCondition(),
      ),
    )
    .limit(1);

  return row ?? null;
}

async function rebuildCardState(
  userId: string,
  studyCardId: string,
  introducedAt: Date,
  baseline: SerializedFsrsStateProjection | null,
): Promise<FsrsStateProjection> {
  const history = await getDb()
    .select({
      rating: reviewEvent.rating,
      reviewedAt: reviewEvent.reviewedAt,
      sequence: reviewEvent.sequence,
    })
    .from(reviewEvent)
    .where(
      and(
        eq(reviewEvent.userId, userId),
        eq(reviewEvent.studyCardId, studyCardId),
        eq(reviewEvent.source, "gooseberry"),
        sql`NOT EXISTS (SELECT 1 FROM study_review_undo undo WHERE undo.review_id = ${reviewEvent.id})`,
      ),
    )
    .orderBy(asc(reviewEvent.reviewedAt), asc(reviewEvent.sequence));

  return replayReviewHistory(
    introducedAt,
    history.map((event) => ({
      ...event,
      rating: ReviewRatingSchema.parse(event.rating),
    })),
    baseline ? deserializeFsrsState(baseline) : null,
  );
}

async function persistReview(input: {
  userId: string;
  studyCardId: string;
  rating: ReviewRatingValue;
  reviewedAt: Date;
  durationMs?: number;
  reviewEventId: string;
  exposureId: string;
  exposedAt: Date;
  expectedRevision: number | null;
  nextState: FsrsStateProjection;
  activityDay: StudyDayContext;
  templateKey: string;
  wordSetItemId: string;
  wordSetId: string;
  sessionId?: string;
}) {
  const db = getDb();
  const eventWrite = db.insert(reviewEvent).values({
    id: input.reviewEventId,
    userId: input.userId,
    studyCardId: input.studyCardId,
    rating: input.rating,
    reviewedAt: input.reviewedAt,
    durationMs: input.durationMs,
    sourceMetadata: {
      exposureId: input.exposureId,
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    },
  });
  const stateWrite = db.execute(
    writeCardStateIfUnchanged({
      userId: input.userId,
      studyCardId: input.studyCardId,
      state: input.nextState,
      expectedRevision: input.expectedRevision,
      lastReviewEventId: input.reviewEventId,
    }),
  );

  await db.batch([
    db.execute(lockStudyNote(input.wordSetItemId)),
    // Recheck cancellation under the same note lock as Undo.
    db.execute(sql`SELECT 1 / CASE WHEN NOT EXISTS (
      SELECT 1 FROM study_review_undo WHERE review_id = ${input.reviewEventId} OR exposure_id = ${input.exposureId})
      THEN 1 ELSE 0 END AS committed`),
    eventWrite,
    stateWrite,
    db.execute(consumeStudyExposure(input)),
    db.execute(sql`UPDATE word_set_item SET last_exposed_at = greatest(last_exposed_at, ${input.exposedAt}::timestamptz)
      WHERE id = (SELECT word_set_item_id FROM study_exposure WHERE id = ${input.exposureId} AND user_id = ${input.userId})`),
    db.execute(sql`INSERT INTO study_activity
      (review_id,user_id,completed_at,credited_date,study_time_zone,template_key,study_card_id,word_set_item_id,word_set_id)
      VALUES (${input.reviewEventId},${input.userId},${input.exposedAt},${input.activityDay.creditedDate}::date,
        ${input.activityDay.timeZone},${input.templateKey},${input.studyCardId},${input.wordSetItemId},${input.wordSetId})`),
  ]);
}

function toDueReviewCard(row: ReviewCardRow): DueReviewCard {
  return {
    id: row.id,
    wordSetItemId: row.wordSetItemId,
    wordSetId: row.wordSetId,
    wordSetName: row.wordSetName,
    sourceLang: row.sourceLang,
    targetLang: row.targetLang,
    templateKey: row.templateKey,
    original: row.original,
    translation: row.translation,
    ...studyContent(row),
    state: row.projection
      ? projectionFromRow(row.projection)
      : row.baseline
        ? deserializeFsrsState(row.baseline)
        : createInitialFsrsState(row.introducedAt),
    revision: row.projection?.revision ?? null,
  };
}

function projectionFromRow(
  row: NonNullable<ReviewCardRow["projection"]>,
): FsrsStateProjection {
  return {
    dueAt: row.dueAt,
    stability: row.stability,
    difficulty: row.difficulty,
    elapsedDays: row.elapsedDays,
    scheduledDays: row.scheduledDays,
    learningSteps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state as FsrsCardStateValue,
    lastReviewAt: row.lastReviewAt,
    schedulerVersion: row.schedulerVersion,
  };
}

function isRevisionConflict(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.toLowerCase().includes("division by zero") ||
      (error.cause !== undefined && isRevisionConflict(error.cause)))
  );
}

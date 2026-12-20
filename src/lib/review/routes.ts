import { errorEnvelope } from "@/i18n/errors";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import {
  getDueReviewCards,
  getReviewQueueTiming,
  exposureAwareRatingPreviews,
  getRecordedCardAvailableAt,
  recordReview,
  undoReview,
  ReviewUndoneError,
  ReviewCardNotDueError,
  ReviewCardNotFoundError,
  ReviewWriteConflictError,
  activateReviewCard,
  ReviewWordSeenTodayError,
} from "@/db/reviewRepo";
import { previewRatings } from "@/lib/review/fsrs";
import { ReviewRatingSchema } from "@/lib/review/model";
import { getStudyDay, serializeStudyDay } from "@/db/studyDay";
import { requestTimeZone } from "@/lib/review/timeZone";
import { recordDisplayedStudyCardExposure } from "@/db/studyExposureRepo";
import {
  assertOwnedStudyScope,
  getOwnedStudyCardSet,
  StudyScopeNotFoundError,
} from "@/db/studyScope";
import { parseStudyQuery, StudyScopeSchema } from "@/lib/review/scope";
import { getStudyActivityCredit } from "@/db/studyActivityRepo";

const SubmitReviewSchema = z.object({
  reviewId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
  studyCardId: z.string().uuid(),
  exposureId: z.string().uuid(),
  rating: ReviewRatingSchema,
  reviewedAt: z.string().datetime(),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(24 * 60 * 60 * 1000)
    .optional(),
});

const ReviewQueueQuerySchema = z
  .array(z.string().uuid())
  .max(100, "Too many excluded cards");

const REVIEW_QUEUE_SIZE = 20;

export async function getStudyQueue(request: Request, wordSetId?: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const url = new URL(request.url);
    const { scope, filter } = wordSetId
      ? parseStudyQuery(
          new URLSearchParams({
            scope: "sets",
            set: wordSetId,
            filter: url.searchParams.get("filter") ?? "all_available",
          }),
        )
      : parseStudyQuery(url.searchParams);
    const excludedStudyCardIds = ReviewQueueQuerySchema.parse(
      url.searchParams.getAll("exclude"),
    );
    const skippedStudyCardIds = ReviewQueueQuerySchema.parse(
      url.searchParams.getAll("skip"),
    );
    await assertOwnedStudyScope(session.user.id, scope);
    const now = new Date();
    const studyDay = await getStudyDay(
      session.user.id,
      now,
      requestTimeZone(request),
    );
    const cards = await getDueReviewCards({
      userId: session.user.id,
      scope,
      filter,
      now,
      limit: REVIEW_QUEUE_SIZE,
      excludedStudyCardIds,
      skippedStudyCardIds,
      studyDay,
    });
    const responseCards = cards.map((card) => ({
      ...card,
      ratings: exposureAwareRatingPreviews(
        card.templateKey,
        previewRatings(card.state, now),
        now,
        studyDay,
      ),
    }));
    const timing = await getReviewQueueTiming({
      userId: session.user.id,
      scope,
      filter,
      now,
      studyDay,
    });

    return NextResponse.json({
      scope,
      filter,
      cards: responseCards,
      ...timing,
      studyDay: serializeStudyDay(studyDay, now),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          errorCode: "errors.invalidReviewQueueRequest",
          details: error.message,
        },
        { status: 400 },
      );
    }
    if (error instanceof StudyScopeNotFoundError) {
      return NextResponse.json(
        { ...errorEnvelope(error, "errors.couldNotOpenThisExercise") },
        { status: 404 },
      );
    }
    console.error("Error loading review card:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToLoadReviewCard" },
      { status: 500 },
    );
  }
}

export async function submitStudyReview(request: Request, wordSetId?: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const input = SubmitReviewSchema.parse(
      await request.json().catch(() => null),
    );
    const id = wordSetId
      ? parseSingleSetId(wordSetId)
      : await getOwnedStudyCardSet(session.user.id, input.studyCardId);
    const now = new Date();
    const studyDay = await getStudyDay(
      session.user.id,
      now,
      requestTimeZone(request),
    );
    const state = await recordReview({
      userId: session.user.id,
      wordSetId: id,
      studyCardId: input.studyCardId,
      exposureId: input.exposureId,
      now,
      studyDay,
      reviewEventId: input.reviewId,
      rating: input.rating,
      sessionId: input.sessionId,
      durationMs: input.durationMs,
      reviewedAt: new Date(input.reviewedAt),
    });

    const nextAvailableAt = await getRecordedCardAvailableAt({
      userId: session.user.id,
      wordSetId: id,
      studyCardId: input.studyCardId,
      state,
      studyDay,
    });
    const activityCredit = await getStudyActivityCredit(
      session.user.id,
      input.reviewId,
    );
    return NextResponse.json({
      success: true,
      state,
      nextAvailableAt,
      activityCredit,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { errorCode: "errors.invalidReview", details: error.message },
        { status: 400 },
      );
    }
    if (
      error instanceof ReviewCardNotFoundError ||
      error instanceof StudyScopeNotFoundError
    ) {
      return NextResponse.json(
        { ...errorEnvelope(error, "errors.couldNotOpenThisExercise") },
        { status: 404 },
      );
    }
    if (error instanceof ReviewCardNotDueError) {
      return NextResponse.json(
        { ...errorEnvelope(error, "errors.couldNotOpenThisExercise") },
        { status: 409 },
      );
    }
    if (error instanceof ReviewUndoneError) {
      return NextResponse.json(
        { errorCode: "errors.reviewWasUndone" },
        { status: 409 },
      );
    }
    if (error instanceof ReviewWriteConflictError) {
      return NextResponse.json(
        { errorCode: "errors.theCardChangedPleaseTryAgain" },
        { status: 409 },
      );
    }

    console.error("Error recording review:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToRecordReview" },
      { status: 500 },
    );
  }
}

const UndoReviewSchema = SubmitReviewSchema.omit({ durationMs: true }).extend({
  sessionId: z.string().uuid(),
  replacementExposureId: z.string().uuid(),
});

export async function undoStudyReview(request: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  try {
    const input = UndoReviewSchema.parse(
      await request.json().catch(() => null),
    );
    const wordSetId = await getOwnedStudyCardSet(
      session.user.id,
      input.studyCardId,
    );
    const now = new Date();
    const result = await undoReview({
      ...input,
      studyDay: await getStudyDay(
        session.user.id,
        now,
        requestTimeZone(request),
      ),
      userId: session.user.id,
      wordSetId,
      reviewEventId: input.reviewId,
      reviewedAt: new Date(input.reviewedAt),
      now,
    });
    return NextResponse.json({
      card: {
        ...result.card,
        ratings: exposureAwareRatingPreviews(
          result.card.templateKey,
          previewRatings(result.card.state, now),
          now,
          result.studyDay,
        ),
      },
      exposure: result.exposure,
      resumable: result.resumable,
      exposedAt: now,
      studyDay: serializeStudyDay(result.studyDay, now),
    });
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { errorCode: "errors.invalidReview" },
        { status: 400 },
      );
    if (
      error instanceof ReviewCardNotFoundError ||
      error instanceof StudyScopeNotFoundError
    )
      return NextResponse.json(
        { errorCode: "errors.reviewCardNotFound" },
        { status: 404 },
      );
    if (error instanceof ReviewWriteConflictError)
      return NextResponse.json(
        { errorCode: "errors.couldNotUndoChangedReview" },
        { status: 409 },
      );
    console.error("Error undoing review:", error);
    return NextResponse.json(
      { errorCode: "errors.couldNotUndoReview" },
      { status: 500 },
    );
  }
}

const ActivateSchema = z.object({
  exposureId: z.string().uuid(),
  studyCardId: z.string().uuid(),
  displayed: z.boolean().default(false),
});

export async function activateStudyCard(request: Request, wordSetId?: string) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  try {
    const input = ActivateSchema.parse(await request.json().catch(() => null));
    const id = wordSetId
      ? parseSingleSetId(wordSetId)
      : await getOwnedStudyCardSet(session.user.id, input.studyCardId);
    const now = new Date();
    const studyDay = await getStudyDay(
      session.user.id,
      now,
      requestTimeZone(request),
    );
    try {
      const result = await activateReviewCard({
        ...input,
        userId: session.user.id,
        wordSetId: id,
        now,
        studyDay,
      });
      return NextResponse.json({
        card: {
          ...result.card,
          ratings: exposureAwareRatingPreviews(
            result.card.templateKey,
            previewRatings(result.card.state, now),
            now,
            studyDay,
          ),
        },
        exposure: {
          id: result.exposure.id,
          studyCardId: result.exposure.studyCardId,
          wordSetItemId: result.exposure.wordSetItemId,
          activatedAt: result.exposure.activatedAt,
          stateBefore: result.exposure.stateBefore,
          repsBefore: result.exposure.repsBefore,
        },
        exposedAt: now,
        studyDay: serializeStudyDay(studyDay, now),
      });
    } catch (error) {
      if (
        input.displayed &&
        (error instanceof ReviewCardNotDueError ||
          error instanceof ReviewCardNotFoundError ||
          error instanceof ReviewWriteConflictError)
      ) {
        await recordDisplayedStudyCardExposure({
          userId: session.user.id,
          wordSetId: id,
          studyCardId: input.studyCardId,
          now,
        });
      }
      if (error instanceof ReviewWordSeenTodayError) {
        return NextResponse.json(
          {
            ...errorEnvelope(error, "errors.couldNotOpenThisExercise"),
            code: "word_seen_today",
            studyDay: serializeStudyDay(studyDay, now),
          },
          { status: 409 },
        );
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        { errorCode: "errors.invalidExerciseRequest" },
        { status: 400 },
      );
    if (
      error instanceof ReviewCardNotFoundError ||
      error instanceof StudyScopeNotFoundError
    )
      return NextResponse.json(
        { ...errorEnvelope(error, "errors.couldNotOpenThisExercise") },
        { status: 404 },
      );
    if (
      error instanceof ReviewCardNotDueError ||
      error instanceof ReviewWriteConflictError
    ) {
      return NextResponse.json(
        {
          ...errorEnvelope(error, "errors.couldNotOpenThisExercise"),
          code: "unavailable",
        },
        { status: 409 },
      );
    }
    console.error("Error opening study exercise:", error);
    return NextResponse.json(
      { errorCode: "errors.couldNotOpenThisExercise" },
      { status: 500 },
    );
  }
}

function parseSingleSetId(id: string) {
  const scope = StudyScopeSchema.parse({ kind: "sets", setIds: [id] });
  return scope.kind === "sets" ? scope.setIds[0] : id;
}

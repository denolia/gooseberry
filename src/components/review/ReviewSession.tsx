"use client";
import { studyContent, type StudyContent } from "@/lib/vocabulary/studyFields";
import type { UiMessage } from "@/i18n/messages";
import { messageFromError, errorFromResponse } from "@/i18n/errors";

import { useI18n } from "@/i18n/client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BookOpen,
  EllipsisVertical,
  Leaf,
  ListOrdered,
  Repeat2,
  Undo2,
  X,
} from "lucide-react";
import { SourceAudioButton } from "@/components/ui/SourceAudioButton";
import { BottomPanelLayout } from "@/components/ui/BottomPanelLayout";
import type { WordChatContext } from "@/app/utils/wordChat";
import {
  wordChatActions,
  WordChatDialog,
} from "@/components/chat/wordChatActions";
import { isNewState, reviewControls } from "@/lib/review/controls";
import { REVIEW_STATE_MESSAGES } from "@/lib/review/stats";
import { formatReviewInterval } from "@/lib/review/formatInterval";
import type { FsrsCardStateValue, ReviewModeValue } from "@/lib/review/model";
import { withAutomaticRetries } from "@/lib/review/retry";
import { fetchStudy, watchStudyDay } from "@/lib/review/timeZone";
import {
  filterExposedReviewQueue,
  mergeReviewQueue,
  shouldRefillReviewQueue,
} from "@/lib/review/queue";
import type { NewWordGroup } from "@/lib/review/policy";
import type { StudyDay } from "@/lib/review/exposure";
import {
  studySearchParams,
  type StudyFilter,
  type StudyScope,
} from "@/lib/review/scope";
import {
  getStudyCardTemplate,
  getApplicableNoteTemplateKeys,
  type StudyCardTemplateKey,
} from "@/lib/review/templates";
import { exerciseFieldLanguage } from "./exercises";
import { StudyAnswer, StudyDetails } from "./StudyAnswer";
import { MoveWordDialog } from "@/components/anki/MoveWordDialog";
import { deleteNote, type SavedNote } from "@/components/anki/noteClient";
import type { WordSetOption } from "@/components/anki/useWordSets";
import { StudyCardEditorDialog } from "./StudyCardEditorDialog";
import styles from "./ReviewSession.module.css";
import { useStudyExposure, type ActivatedStudyCard } from "./useStudyExposure";
import { useStudyActivity } from "./useStudyActivity";
import { StudyActivitySummary } from "./StudyActivityPanel";

const StudyQueueInspector =
  process.env.NODE_ENV === "development"
    ? lazy(() => import("./StudyQueueInspector"))
    : null;

type Rating = 1 | 2 | 3 | 4;

type RatingPreview = {
  rating: Rating;
  dueAt: string;
  intervalMs: number;
  state: number;
};

export type ReviewCard = StudyContent & {
  group?: NewWordGroup;
  presentationId?: string;
  resuming?: boolean;
  id: string;
  wordSetItemId: string;
  templateKey: StudyCardTemplateKey;
  wordSetId: string;
  wordSetName: string;
  sourceLang: string;
  targetLang: string;
  original: string;
  translation: string;
  state: {
    state: FsrsCardStateValue;
    dueAt?: string;
    lastReviewAt?: string | null;
  };
  ratings: RatingPreview[];
};

type ReviewSubmission = {
  sessionId: string;
  reviewId: string;
  studyCardId: string;
  exposureId: string;
  rating: Rating;
  reviewedAt: string;
  durationMs: number;
};

type QueuedReview = ReviewSubmission & {
  wordSetItemId: string;
  introduction: boolean;
};

type AnswerHistoryEntry = {
  card: ReviewCard;
  submission: ReviewSubmission;
  typedAnswer: string;
};
type ReviewDraft = { typedAnswer: string; revealed: boolean };
type CardDialog = "editor" | "move" | WordChatContext;

const MAX_QUEUE_EXCLUSIONS = 100;

export function ReviewSession({
  scope,
  filter = "all_available",
  reviewMode,
}: {
  scope: StudyScope;
  filter?: StudyFilter;
  reviewMode: ReviewModeValue;
}) {
  const scopeSearch = studySearchParams(scope, filter).toString();
  const { t } = useI18n();
  const { status } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [cardAction, setCardAction] = useState<
    "menu" | CardDialog | "removing" | null
  >(null);
  const chat = typeof cardAction === "object" ? cardAction : null;
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuContainer = useRef<HTMLDivElement>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextDueAt, setNextDueAt] = useState<string | null>(null);
  const [studyDay, setStudyDay] = useState<StudyDay | null>(null);
  const [exposureDeferredCount, setExposureDeferredCount] = useState(0);
  const [allowanceBlockedCount, setAllowanceBlockedCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [error, setError] = useState<UiMessage | null>(null);
  const [failedReviews, setFailedReviews] = useState<QueuedReview[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [undoing, setUndoing] = useState(false);
  const [undoPending, setUndoPending] = useState(false);
  const removing = cardAction === "removing";
  const controlsDisabled = undoPending || removing;
  const [undoError, setUndoError] = useState<UiMessage | null>(null);
  const historyRef = useRef<AnswerHistoryEntry[]>([]);
  const draftsRef = useRef(new Map<string, ReviewDraft>());
  const sessionIdRef = useRef<string | null>(null);
  const cancelledReviewsRef = useRef(new Set<string>());
  const undoRequestRef = useRef<{
    entry: AnswerHistoryEntry;
    replacementExposureId: string;
  } | null>(null);
  const undoRunningRef = useRef(false);
  const queueGenerationRef = useRef(0);
  const activity = useStudyActivity(studyDay);
  const { addReview, startSave, completeSave, failSave } = activity;
  const cardsRef = useRef<ReviewCard[]>([]);
  type PendingReview = Pick<
    QueuedReview,
    "studyCardId" | "wordSetItemId" | "introduction"
  >;
  const [pendingReviews, setPendingReviews] = useState(
    new Map<string, PendingReview>(),
  );
  const pendingReviewsRef = useRef(pendingReviews);
  const updatePendingReview = useCallback(
    (id: string, review?: PendingReview) => {
      const next = new Map(pendingReviewsRef.current);
      if (review) next.set(id, review);
      else next.delete(id);
      pendingReviewsRef.current = next;
      setPendingReviews(next);
    },
    [],
  );
  const failedReviewsRef = useRef<QueuedReview[]>([]);
  const ignoredCardIdsRef = useRef(new Set<string>());
  const scheduledReviewsRef = useRef(new Map<string, string>());
  const loadingQueueRef = useRef(false);
  const queueRefreshPendingRef = useRef(false);
  const studyDayRef = useRef<StudyDay | null>(null);
  const seenNotesRef = useRef(new Map<string, number>());
  const presentedCardIdRef = useRef<string | null>(null);
  const revealedCardIdRef = useRef<string | null>(null);
  const audioButtonRef = useRef<HTMLButtonElement | null>(null);
  const shownAt = useRef(0);
  const card = cards[0] ?? null;
  const reviewing = status === "authenticated" && card !== null;

  const updateCards = useCallback((nextCards: ReviewCard[]) => {
    cardsRef.current = nextCards;
    setCards(nextCards);
  }, []);

  const acceptStudyDay = useCallback((incoming: StudyDay) => {
    const current = studyDayRef.current;
    if (
      current?.serverNow &&
      incoming.serverNow &&
      incoming.serverNow < current.serverNow
    )
      return current;
    studyDayRef.current = incoming;
    setStudyDay(incoming);
    const start = new Date(incoming.startAt).getTime();
    for (const [noteId, seenAt] of seenNotesRef.current) {
      if (seenAt < start) seenNotesRef.current.delete(noteId);
    }
    const visible = cardsRef.current[0];
    if (visible && presentedCardIdRef.current === visible.id) {
      seenNotesRef.current.set(
        visible.wordSetItemId,
        Math.max(seenNotesRef.current.get(visible.wordSetItemId) ?? 0, start),
      );
    }
    return incoming;
  }, []);

  const onRecorded = useCallback(
    (result: ActivatedStudyCard<ReviewCard>) => {
      if (cardsRef.current[0]?.id !== result.card.id) return;
      const day = acceptStudyDay(result.studyDay);
      const seenAt = new Date(result.exposedAt).getTime();
      seenNotesRef.current.set(
        result.card.wordSetItemId,
        Math.max(
          seenNotesRef.current.get(result.card.wordSetItemId) ?? 0,
          seenAt,
        ),
      );
      void queryClient.invalidateQueries({
        queryKey: ["wordSets"],
        refetchType: "none",
      });
      updateCards(
        filterExposedReviewQueue(
          cardsRef.current,
          seenNotesRef.current,
          new Date(day.startAt).getTime(),
          true,
        ),
      );
    },
    [acceptStudyDay, queryClient, updateCards],
  );

  const onPresented = useCallback(
    (cardId: string) => {
      const current = cardsRef.current[0];
      if (current?.id !== cardId) return;
      if (presentedCardIdRef.current !== cardId) {
        presentedCardIdRef.current = cardId;
        shownAt.current = performance.now();
      }
      const day = studyDayRef.current;
      if (!day) return;
      const dayStart = new Date(day.startAt).getTime();
      // The local map guards the buffer immediately; server confirmation records
      // the exact timestamp. Fetching a waiting card never marks it as seen.
      seenNotesRef.current.set(
        current.wordSetItemId,
        Math.max(
          seenNotesRef.current.get(current.wordSetItemId) ?? 0,
          dayStart,
        ),
      );
      updateCards(
        filterExposedReviewQueue(
          cardsRef.current,
          seenNotesRef.current,
          dayStart,
          true,
        ),
      );
    },
    [updateCards],
  );

  const updateFailedReviews = useCallback(
    (update: (current: QueuedReview[]) => QueuedReview[]) => {
      const next = update(failedReviewsRef.current);
      failedReviewsRef.current = next;
      setFailedReviews(next);
    },
    [],
  );

  const loadCards = useCallback(
    async function loadQueue({
      replace = false,
    }: { replace?: boolean } = {}): Promise<void> {
      if (undoRequestRef.current) return;
      if (loadingQueueRef.current) {
        queueRefreshPendingRef.current = true;
        return;
      }

      const currentCards = replace ? [] : cardsRef.current;
      const pending = Array.from(pendingReviewsRef.current.values());
      // The next group is determined by saved answers. Keep studying buffered
      // cards immediately, but wait at the boundary for out-of-order saves.
      if (
        !currentCards.length &&
        pending.some((review) => review.introduction)
      ) {
        setLoadingMore(true);
        return;
      }
      const exclusions = new Set([
        ...currentCards.map(({ id }) => id),
        ...pending.map(({ studyCardId }) => studyCardId),
      ]);
      // A failed answer is out of rotation until Retry or Undo. Unlike a
      // buffered card, it must not prevent the next group from loading.
      const skipped = new Set([
        ...failedReviewsRef.current.map(({ studyCardId }) => studyCardId),
        ...ignoredCardIdsRef.current,
      ]);
      if (
        exclusions.size > MAX_QUEUE_EXCLUSIONS ||
        skipped.size > MAX_QUEUE_EXCLUSIONS
      )
        return;

      loadingQueueRef.current = true;
      const requestedAt = Date.now();
      const generation = queueGenerationRef.current;
      if (replace) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }

      const search = new URLSearchParams(scopeSearch);
      for (const studyCardId of exclusions) {
        search.append("exclude", studyCardId);
      }
      for (const studyCardId of skipped) {
        search.append("skip", studyCardId);
      }

      try {
        const encodedSearch = search.toString();
        const query = encodedSearch ? `?${encodedSearch}` : "";
        const response = await fetchStudy(`/api/study/queue${query}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw errorFromResponse(body, "errors.couldNotLoadTheNextReview");
        }

        const body = (await response.json()) as {
          cards: ReviewCard[];
          nextDueAt?: string | null;
          studyDay?: StudyDay;
          exposureDeferredCount?: number;
          allowanceBlockedCount?: number;
        };
        if (generation !== queueGenerationRef.current || undoRequestRef.current)
          return;
        // Answers can advance the queue while this request is in flight.
        // Merge against the live queue so they never reappear from a snapshot.
        const liveCards = replace ? [] : cardsRef.current;
        const unavailable = new Set([
          ...Array.from(
            pendingReviewsRef.current.values(),
            ({ studyCardId }) => studyCardId,
          ),
          ...failedReviewsRef.current.map(({ studyCardId }) => studyCardId),
          ...ignoredCardIdsRef.current,
        ]);
        const incoming = body.cards.filter(({ id }) => !unavailable.has(id));
        const day = body.studyDay
          ? acceptStudyDay(body.studyDay)
          : studyDayRef.current;
        const merged = mergeReviewQueue(liveCards, incoming);
        const nextCards = day
          ? filterExposedReviewQueue(
              merged,
              seenNotesRef.current,
              new Date(day.startAt).getTime(),
              liveCards.length > 0,
            )
          : merged;
        const startsNewCard = liveCards.length === 0 && nextCards.length > 0;
        updateCards(nextCards);
        const upcoming = body.nextDueAt ? [body.nextDueAt] : [];
        for (const [id, dueAt] of scheduledReviewsRef.current) {
          if (new Date(dueAt).getTime() <= requestedAt) {
            scheduledReviewsRef.current.delete(id);
          } else {
            upcoming.push(dueAt);
          }
        }
        upcoming.sort();
        setNextDueAt(upcoming[0] ?? null);
        setExposureDeferredCount(body.exposureDeferredCount ?? 0);
        setAllowanceBlockedCount(body.allowanceBlockedCount ?? 0);

        if (replace || startsNewCard) {
          const draft = nextCards[0] && draftsRef.current.get(nextCards[0].id);
          setRevealed(draft?.revealed ?? false);
          setTypedAnswer(draft?.typedAnswer ?? "");
          revealedCardIdRef.current = draft?.revealed ? nextCards[0].id : null;
          shownAt.current = performance.now();
        }
      } catch (loadError) {
        if (generation !== queueGenerationRef.current || undoRequestRef.current)
          return;
        if (replace || currentCards.length === 0) {
          setError(
            messageFromError(loadError, "errors.couldNotLoadTheNextReview"),
          );
        }
      } finally {
        loadingQueueRef.current = false;
        if (replace) setLoading(false);
        else {
          // An older request may have finished during the last save.
          const waitingForIntroduction =
            cardsRef.current.length === 0 &&
            Array.from(pendingReviewsRef.current.values()).some(
              (review) => review.introduction,
            );
          setLoadingMore(waitingForIntroduction);
        }
        if (queueRefreshPendingRef.current) {
          queueRefreshPendingRef.current = false;
          queueMicrotask(() => void loadQueue());
        }
      }
    },
    [acceptStudyDay, updateCards, scopeSearch],
  );

  const {
    getPresentationId,
    clear: clearExposure,
    renew: renewExposure,
  } = useStudyExposure<ReviewCard>({
    studyCardId: card?.id,
    presentationId: card?.presentationId,
    onPresented,
    onRecorded,
  });

  const sendReview = useCallback(
    async (review: QueuedReview) => {
      const { wordSetItemId, introduction, ...submission } = review;
      if (cancelledReviewsRef.current.has(submission.reviewId)) return;
      updatePendingReview(submission.reviewId, {
        studyCardId: submission.studyCardId,
        wordSetItemId,
        introduction,
      });
      startSave(submission.reviewId);

      try {
        let creditedDate: string | undefined;
        await withAutomaticRetries(async () => {
          if (cancelledReviewsRef.current.has(submission.reviewId)) return;
          const response = await fetchStudy("/api/study/reviews", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(submission),
            keepalive: true,
          });
          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw errorFromResponse(body, "errors.couldNotSaveThisReview");
          }
          const body = await response.json();
          if (cancelledReviewsRef.current.has(submission.reviewId)) return;
          creditedDate = body.activityCredit?.creditedDate;
          const dueAt = (body.nextAvailableAt ?? body.state?.dueAt) as
            string | undefined;
          if (dueAt) {
            scheduledReviewsRef.current.set(submission.studyCardId, dueAt);
            setNextDueAt((current) =>
              !current || new Date(dueAt) < new Date(current) ? dueAt : current,
            );
          }
        });
        updatePendingReview(submission.reviewId);
        if (cancelledReviewsRef.current.has(submission.reviewId)) return;
        completeSave(submission.reviewId, creditedDate);
        void queryClient.invalidateQueries({ queryKey: ["wordSets"] });
      } catch {
        updatePendingReview(submission.reviewId);
        if (cancelledReviewsRef.current.has(submission.reviewId)) return;
        failSave(submission.reviewId);
        updateFailedReviews((current) =>
          current.some(({ reviewId }) => reviewId === submission.reviewId)
            ? current
            : [...current, review],
        );
      } finally {
        if (
          introduction &&
          !cardsRef.current.length &&
          !cancelledReviewsRef.current.has(submission.reviewId)
        ) {
          void loadCards();
        }
      }
    },
    [
      loadCards,
      queryClient,
      updateFailedReviews,
      updatePendingReview,
      startSave,
      completeSave,
      failSave,
    ],
  );

  useEffect(() => {
    if (status === "authenticated") {
      let active = true;
      queueMicrotask(() => {
        if (active) void loadCards({ replace: true });
      });
      return () => {
        active = false;
      };
    }
    if (status === "unauthenticated") router.replace("/");
  }, [loadCards, router, status]);

  useEffect(() => {
    if (!reviewing || !nextDueAt) return;
    const timeout = setTimeout(
      () => {
        if (loadingQueueRef.current) {
          setNextDueAt(new Date(Date.now() + 500).toISOString());
        } else {
          void loadCards();
        }
      },
      Math.min(
        2_147_483_647,
        Math.max(0, new Date(nextDueAt).getTime() - Date.now()),
      ),
    );
    return () => clearTimeout(timeout);
  }, [loadCards, nextDueAt, reviewing]);

  useEffect(() => {
    if (!reviewing) return;
    return watchStudyDay(
      (zoneChanged) => {
        if (zoneChanged) {
          // Keep the open prompt and undo drafts. Recheck waiting cards against
          // the new local day before showing them.
          queueGenerationRef.current++;
          scheduledReviewsRef.current.clear();
          updateCards(
            cardsRef.current.filter((entry, index) => !index || entry.resuming),
          );
        }
        void renewExposure();
        void loadCards();
      },
      { nextStartAt: studyDay?.nextStartAt, refreshOnFocus: true },
    );
  }, [studyDay?.nextStartAt, loadCards, renewExposure, reviewing, updateCards]);

  const revealAnswer = useCallback(() => {
    if (!card || undoRequestRef.current) return;
    revealedCardIdRef.current = card.id;
    setRevealed(true);
  }, [card]);

  const submitRating = useCallback(
    (rating: Rating) => {
      if (
        !card ||
        undoRequestRef.current ||
        revealedCardIdRef.current !== card.id
      )
        return;

      onPresented(card.id);
      const presentationId = getPresentationId();
      if (!presentationId) return;

      revealedCardIdRef.current = null;
      const submission: ReviewSubmission = {
        sessionId: (sessionIdRef.current ??= crypto.randomUUID()),
        reviewId: crypto.randomUUID(),
        studyCardId: card.id,
        exposureId: presentationId,
        rating,
        reviewedAt: new Date().toISOString(),
        durationMs: Math.max(
          0,
          Math.round(performance.now() - shownAt.current),
        ),
      };
      historyRef.current.push({ card, submission, typedAnswer });
      setUndoCount(historyRef.current.length);
      setUndoError(null);
      draftsRef.current.delete(card.id);
      const remainingCards = cardsRef.current.slice(1);
      const draft =
        remainingCards[0] && draftsRef.current.get(remainingCards[0].id);
      revealedCardIdRef.current = draft?.revealed ? remainingCards[0].id : null;
      addReview(submission.reviewId);
      presentedCardIdRef.current = null;
      clearExposure();
      updateCards(remainingCards);
      setRevealed(draft?.revealed ?? false);
      setTypedAnswer(draft?.typedAnswer ?? "");
      setError(null);
      shownAt.current = performance.now();
      window.scrollTo({ top: 0, behavior: "instant" });
      const introduction = isNewState(card.state.state);
      void sendReview({
        ...submission,
        wordSetItemId: card.wordSetItemId,
        introduction,
      });

      if (shouldRefillReviewQueue(remainingCards, !introduction)) {
        void loadCards();
      }
    },
    [
      card,
      typedAnswer,
      addReview,
      clearExposure,
      getPresentationId,
      onPresented,
      loadCards,
      sendReview,
      updateCards,
    ],
  );

  const retryFailedReview = useCallback(() => {
    if (undoRequestRef.current) return;
    const failed = failedReviewsRef.current[0];
    if (!failed) return;
    updateFailedReviews((current) => current.slice(1));
    void sendReview(failed);
  }, [sendReview, updateFailedReviews]);

  const ignoreFailedReview = useCallback(() => {
    if (undoRequestRef.current) return;
    const failed = failedReviewsRef.current[0];
    if (!failed) return;
    ignoredCardIdsRef.current.add(failed.studyCardId);
    updateFailedReviews((current) => current.slice(1));
  }, [updateFailedReviews]);

  const undoLastAnswer = useCallback(async () => {
    if (undoRunningRef.current) return;
    const entry = undoRequestRef.current?.entry ?? historyRef.current.at(-1);
    if (!entry) return;
    if (!undoRequestRef.current) {
      const visible = cardsRef.current[0];
      if (visible) {
        draftsRef.current.set(visible.id, { typedAnswer, revealed });
        updateCards([
          {
            ...visible,
            presentationId: getPresentationId() ?? undefined,
            resuming: true,
          },
          ...cardsRef.current.slice(1),
        ]);
      }
      undoRequestRef.current = {
        entry,
        replacementExposureId: crypto.randomUUID(),
      };
      setUndoPending(true);
      queueGenerationRef.current++;
    }
    const operation = undoRequestRef.current;
    startSave(`undo:${entry.submission.reviewId}`);
    undoRunningRef.current = true;
    setUndoing(true);
    setUndoError(null);
    try {
      const outcome = await withAutomaticRetries(async () => {
        const response = await fetchStudy("/api/study/reviews/undo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            ...entry.submission,
            replacementExposureId: operation.replacementExposureId,
          }),
        });
        const body = await response.json();
        if (!response.ok) {
          const error = errorFromResponse(body, "errors.couldNotUndoReview");
          if (response.status >= 400 && response.status < 500)
            return { rejected: error } as const;
          throw error;
        }
        if (
          !body.card ||
          !body.studyDay ||
          body.exposure?.id !== operation.replacementExposureId ||
          body.card.id !== entry.card.id
        )
          throw new Error("Invalid undo response");
        return {
          result: body as ActivatedStudyCard<ReviewCard> & {
            resumable?: boolean;
          },
        } as const;
      });
      if (outcome.rejected) {
        undoRequestRef.current = null;
        setUndoPending(false);
        completeSave(`undo:${entry.submission.reviewId}`);
        setUndoError(
          messageFromError(
            outcome.rejected,
            "errors.couldNotUndoChangedReview",
          ),
        );
        void loadCards();
        return;
      }
      const result = outcome.result;
      cancelledReviewsRef.current.add(entry.submission.reviewId);
      updatePendingReview(entry.submission.reviewId);
      updateFailedReviews((current) =>
        current.filter(
          (review) => review.reviewId !== entry.submission.reviewId,
        ),
      );
      failSave(entry.submission.reviewId);
      completeSave(`undo:${entry.submission.reviewId}`);
      scheduledReviewsRef.current.delete(entry.card.id);
      ignoredCardIdsRef.current.delete(entry.card.id);
      historyRef.current.pop();
      setUndoCount(historyRef.current.length);
      const restored = {
        ...result.card,
        group: entry.card.group,
        presentationId: result.exposure.id,
        resuming: true,
      };
      if (result.resumable !== false)
        draftsRef.current.set(restored.id, {
          typedAnswer: entry.typedAnswer,
          revealed: true,
        });
      // Crossing a group boundary puts the next group back on the server.
      // Keep interrupted drafts, scheduled work and the rest of this group.
      const waiting = cardsRef.current.filter(
        (candidate) =>
          candidate.id !== restored.id &&
          (result.resumable === false ||
            !restored.group ||
            !candidate.group ||
            (candidate.group.number === restored.group.number &&
              candidate.group.previous === restored.group.previous)),
      );
      presentedCardIdRef.current = null;
      clearExposure();
      acceptStudyDay(result.studyDay);
      const nextCards =
        result.resumable === false ? waiting : [restored, ...waiting];
      const next = nextCards[0];
      const draft = next && draftsRef.current.get(next.id);
      updateCards(nextCards);
      setTypedAnswer(draft?.typedAnswer ?? "");
      setRevealed(draft?.revealed ?? false);
      revealedCardIdRef.current = next && draft?.revealed ? next.id : null;
      if (result.resumable === false)
        setUndoError({ key: "errors.studyChangedAfterUndo" });
      shownAt.current = performance.now();
      setError(null);
      undoRequestRef.current = null;
      setUndoPending(false);
      window.scrollTo({ top: 0, behavior: "instant" });
      void queryClient.invalidateQueries({ queryKey: ["wordSets"] });
      void queryClient.invalidateQueries({ queryKey: ["studyActivity"] });
      void loadCards();
    } catch (error) {
      // An unavailable response does not prove the reversal failed. Keep the
      // same operation UUID and block grading until a retry confirms its result.
      completeSave(`undo:${entry.submission.reviewId}`);
      setUndoError(messageFromError(error, "errors.couldNotUndoReview"));
    } finally {
      undoRunningRef.current = false;
      setUndoing(false);
    }
  }, [
    typedAnswer,
    revealed,
    updateCards,
    getPresentationId,
    startSave,
    completeSave,
    failSave,
    updateFailedReviews,
    updatePendingReview,
    clearExposure,
    acceptStudyDay,
    queryClient,
    loadCards,
  ]);

  function openCardDialog(dialog: CardDialog) {
    menuButton.current?.focus();
    setCardAction(dialog);
  }

  function closeCardActions() {
    setCardAction(null);
    menuButton.current?.focus();
  }

  function refreshAfterNoteChange(updated: ReviewCard[]) {
    // A refill requested before the change can still contain the old note.
    queueGenerationRef.current++;
    if (cardsRef.current[0]?.id !== updated[0]?.id) {
      clearExposure();
      presentedCardIdRef.current = null;
      const next = updated[0];
      const draft = next && draftsRef.current.get(next.id);
      setTypedAnswer(draft?.typedAnswer ?? "");
      setRevealed(draft?.revealed ?? false);
      revealedCardIdRef.current = draft?.revealed ? next.id : null;
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    updateCards(updated);
    closeCardActions();
    void loadCards();
  }

  function applyEditedNote(note: SavedNote) {
    const allowed = getApplicableNoteTemplateKeys(note);
    const content = {
      original: note.original,
      translation: note.translation,
      ...studyContent(note),
    };
    const updated = cardsRef.current.flatMap((exercise) => {
      if (exercise.wordSetItemId !== note.id) return [exercise];
      return allowed.includes(exercise.templateKey)
        ? [{ ...exercise, ...content }]
        : [];
    });
    for (const { card: exercise } of historyRef.current) {
      if (
        exercise.wordSetItemId === note.id &&
        !allowed.includes(exercise.templateKey)
      )
        scheduledReviewsRef.current.delete(exercise.id);
    }
    refreshAfterNoteChange(updated);
    void queryClient.invalidateQueries({ queryKey: ["wordSets"] });
  }

  function removeNoteFromSession(itemId: string) {
    // Undo must not bring a note back into a session it no longer belongs to.
    historyRef.current = historyRef.current.filter(({ card: exercise }) => {
      if (exercise.wordSetItemId !== itemId) return true;
      scheduledReviewsRef.current.delete(exercise.id);
      ignoredCardIdsRef.current.delete(exercise.id);
      return false;
    });
    setUndoCount(historyRef.current.length);
    const remaining = cardsRef.current.filter((exercise) => {
      if (exercise.wordSetItemId !== itemId) return true;
      draftsRef.current.delete(exercise.id);
      return false;
    });
    refreshAfterNoteChange(remaining);
  }

  function applyMovedNote(itemId: string, destination: WordSetOption) {
    if (scope.kind === "sets" && !scope.setIds.includes(destination.id)) {
      removeNoteFromSession(itemId);
      return;
    }
    refreshAfterNoteChange(
      cardsRef.current.map((exercise) =>
        exercise.wordSetItemId === itemId
          ? {
              ...exercise,
              wordSetId: destination.id,
              wordSetName: destination.name,
            }
          : exercise,
      ),
    );
  }

  async function removeCard(current: ReviewCard) {
    if (!window.confirm(t("wordSetManager.removeConfirmation"))) {
      closeCardActions();
      return;
    }
    setCardAction("removing");
    setError(null);
    try {
      await deleteNote(current.wordSetId, current.wordSetItemId);
      removeNoteFromSession(current.wordSetItemId);
      void queryClient.invalidateQueries({ queryKey: ["wordSets"] });
    } catch (cause) {
      closeCardActions();
      setError(messageFromError(cause, "errors.failedToDeleteItem"));
    }
  }

  useEffect(() => {
    if (cardAction !== "menu") return;
    const dismissOutside = (event: PointerEvent | FocusEvent) => {
      if (
        event.target instanceof Node &&
        !menuContainer.current?.contains(event.target)
      ) {
        // A dialog can take focus before the menu listener is removed.
        setCardAction((current) => (current === "menu" ? null : current));
      }
    };
    window.addEventListener("pointerdown", dismissOutside);
    window.addEventListener("focusin", dismissOutside);
    return () => {
      window.removeEventListener("pointerdown", dismissOutside);
      window.removeEventListener("focusin", dismissOutside);
    };
  }, [cardAction]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (cardAction) {
        if (cardAction === "menu" && event.key === "Escape") closeCardActions();
        return;
      }
      const editing =
        event.target instanceof Element &&
        event.target.closest("input, select, textarea, [contenteditable]");
      if (
        !editing &&
        !event.isComposing &&
        !event.altKey &&
        !event.shiftKey &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "z"
      ) {
        if (historyRef.current.length) {
          event.preventDefault();
          if (!event.repeat) void undoLastAnswer();
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest("input, select, textarea, [contenteditable]")
      ) {
        return;
      }
      if (event.key.toLowerCase() === "p") {
        if (audioButtonRef.current) {
          event.preventDefault();
          if (!event.repeat) audioButtonRef.current.click();
        }
        return;
      }
      if (
        (event.key === "Enter" || event.key === " ") &&
        event.target instanceof Element &&
        event.target.closest("button, a, summary")
      ) {
        return;
      }
      if (event.repeat && event.key === " ") {
        event.preventDefault();
        return;
      }
      if (!revealed && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        revealAnswer();
        return;
      }
      if (revealed && card) {
        const control = reviewControls(card.state.state, reviewMode).find(
          ({ shortcut }) => shortcut === event.key,
        );
        if (!control) return;
        event.preventDefault();
        submitRating(control.rating);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    cardAction,
    card,
    revealAnswer,
    revealed,
    reviewMode,
    submitRating,
    undoLastAnswer,
  ]);

  const undoButton = (
    <button
      type="button"
      className={styles.undoButton}
      onClick={() => void undoLastAnswer()}
      disabled={undoCount === 0 || undoing || removing}
      title={t("reviewSession.undoHint")}
      aria-keyshortcuts="Control+z Meta+z"
      aria-busy={undoing}
    >
      <Undo2 size={18} aria-hidden="true" />
      {t(
        undoing
          ? "reviewSession.undoing"
          : undoError && undoPending
            ? "reviewSession.retryUndo"
            : "reviewSession.undo",
      )}
    </button>
  );

  const failureToast = undoError ? (
    <aside className={styles.syncToast} role="alert">
      <p>{t(undoError.key, undoError.values)}</p>
      {undoPending && <div>{undoButton}</div>}
    </aside>
  ) : failedReviews[0] ? (
    <aside className={styles.syncToast} role="alert" aria-live="assertive">
      <p>{t("reviewSession.weHadAnIssueTryingToUpdateYourProgress")}</p>
      <div>
        <button onClick={retryFailedReview}>{t("reviewSession.retry")}</button>
        <button onClick={ignoreFailedReview}>
          {t("reviewSession.ignore")}
        </button>
      </div>
    </aside>
  ) : activity.isError ? (
    <aside className={styles.syncToast} role="status">
      <p>
        {t(activity.data ? "studyActivity.stale" : "studyActivity.unavailable")}
      </p>
    </aside>
  ) : null;

  const Inspector = status === "authenticated" ? StudyQueueInspector : null;
  const queueToggle = Inspector && (
    <button
      type="button"
      className={styles.queueToggle}
      aria-label={t(queueOpen ? "studyQueue.close" : "studyQueue.open")}
      aria-controls={queueOpen ? "study-queue" : undefined}
      aria-expanded={queueOpen}
      onClick={() => setQueueOpen((open) => !open)}
    >
      <ListOrdered size={18} aria-hidden="true" />
    </button>
  );
  const inspector = Inspector && queueOpen && (
    <Suspense fallback={null}>
      <Inspector
        cards={cards}
        scope={scope}
        filter={filter}
        studyDay={studyDay}
        loading={loading || loadingMore}
        nextDueAt={nextDueAt}
        exposureDeferredCount={exposureDeferredCount}
        allowanceBlockedCount={allowanceBlockedCount}
      />
    </Suspense>
  );
  const layoutClass = inspector ? styles.inspecting : styles.reviewLayout;

  if (status === "loading" || loading || (!card && loadingMore)) {
    return (
      <>
        <div className={styles.centered} role="status">
          <Leaf className={styles.loadingLeaf} size={40} aria-hidden="true" />
          <span className={styles.loadingLabel}>
            {t("reviewSession.loadingReview")}
          </span>
        </div>
        {inspector && queueToggle}
        {inspector}
        {failureToast}
      </>
    );
  }

  if (status !== "authenticated") return null;

  // Keep the HUD footprint stable while the activity request completes.
  const activitySummary = <StudyActivitySummary activity={activity.data} />;

  if (error && !card) {
    return (
      <>
        <div className={styles.centered}>
          <p className={styles.error} role="alert">
            {t(error.key, error.values)}
          </p>
          <button
            className={styles.primaryButton}
            onClick={() => void loadCards({ replace: true })}
          >
            {t("moveWordDialog.tryAgain")}
          </button>
          {activitySummary}
          {undoCount > 0 && undoButton}
          <Link className={styles.textLink} href="/anki">
            {t("reviewSession.backToSets")}
          </Link>
        </div>
        {failureToast}
      </>
    );
  }

  if (!card) {
    return (
      <BottomPanelLayout
        className={layoutClass}
        label={t("reviewSession.studyControls")}
        panel={
          <div className={styles.studyControls}>
            {undoCount > 0 && undoButton}
            <Link className={styles.panelAction} href="/anki">
              {t("reviewSession.backToSets")}
            </Link>
          </div>
        }
      >
        {queueToggle}
        <div className={styles.complete}>
          <span className={styles.completeMark} aria-hidden="true">
            ✓
          </span>
          <p className={styles.eyebrow}>{t("reviewSession.sessionComplete")}</p>
          <h1>{t("reviewSession.youReCaughtUp")}</h1>
          <p>
            {t(
              filter === "due_only"
                ? "studyScope.noDue"
                : "studyScope.noAvailable",
            )}
          </p>
          {nextDueAt && (
            <p>
              {t("reviewSession.nextReview")}{" "}
              {new Date(nextDueAt).toLocaleString()}.
            </p>
          )}
          {exposureDeferredCount > 0 && (
            <p>
              {t("reviewSession.repetitionsOfWordsYouVeSeenTodayResumeAfter2")}
            </p>
          )}
          {allowanceBlockedCount > 0 && (
            <p>
              {t("studyActivity.allowanceReached", {
                count: allowanceBlockedCount,
              })}
            </p>
          )}
          {activitySummary}
          <Link className={styles.textLink} href="/profile">
            {t("studyScope.settings")}
          </Link>
        </div>
        {inspector}
        {failureToast}
      </BottomPanelLayout>
    );
  }

  const gradeUnsettled = [...pendingReviews.values(), ...failedReviews].some(
    (review) => review.wordSetItemId === card.wordSetItemId,
  );
  const newCard = isNewState(card.state.state);
  const PhaseIcon = newCard ? BookOpen : Repeat2;
  const controls = reviewControls(card.state.state, reviewMode);
  const template = getStudyCardTemplate(card.templateKey);
  const promptLanguage = exerciseFieldLanguage(
    template.promptField,
    card.sourceLang,
    card.targetLang,
  );
  const answerLanguage = exerciseFieldLanguage(
    template.answerField,
    card.sourceLang,
    card.targetLang,
  );
  const sourceVisibleOnPrompt = template.promptField === "original";
  const audio = card.original.trim() ? (
    <SourceAudioButton
      key={card.original}
      className={styles.listenControl}
      ref={audioButtonRef}
      text={card.original}
      sourceLanguage={card.sourceLang}
      shortcut="P"
    />
  ) : null;

  const answerControls = !revealed ? (
    <button
      className={styles.panelAction}
      onClick={revealAnswer}
      disabled={controlsDisabled}
      autoFocus={!template.requiresTyping}
    >
      {template.requiresTyping
        ? t("reviewSession.checkAnswer")
        : t("reviewSession.showAnswer")}
      <span className={styles.shortcutHint}>
        {template.requiresTyping
          ? t("reviewSession.enter")
          : t("reviewSession.space")}
      </span>
    </button>
  ) : (
    <div
      className={`${styles.ratings} ${
        newCard
          ? styles.newCardRatings
          : reviewMode === "full"
            ? styles.fullRatings
            : styles.simpleRatings
      }`}
    >
      {controls.map((control) => {
        const preview = card.ratings.find(
          ({ rating }) => rating === control.rating,
        );
        if (!preview) return null;

        return (
          <button
            key={control.rating}
            className={`${styles.ratingButton} ${
              styles[`rating${control.rating}`]
            } ${newCard ? styles.okButton : ""}`}
            onClick={() => submitRating(control.rating)}
            disabled={controlsDisabled}
          >
            {control.shortcut && (
              <span className={styles.ratingKey}>
                {control.shortcut === " "
                  ? t("reviewSession.space")
                  : control.shortcut}
              </span>
            )}
            <span className={styles.ratingCopy}>
              <strong>{t(control.labelKey)}</strong>
              <small>{formatReviewInterval(preview.intervalMs)}</small>
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <BottomPanelLayout
      className={layoutClass}
      label={t("reviewSession.studyControls")}
      panel={
        <div className={styles.studyControls}>
          {undoButton}
          {answerControls}
        </div>
      }
    >
      {queueToggle}
      <div className={styles.session}>
        <header className={styles.sessionHeader}>
          <div className={styles.sessionInfo}>
            <h1 title={card.wordSetName}>{card.wordSetName}</h1>
            <p className={styles.languagePair}>
              {promptLanguage.toUpperCase()} → {answerLanguage.toUpperCase()}
              {scope.kind === "all"
                ? ` · ${t("studyScope.allSets")}`
                : scope.setIds.length > 1
                  ? ` · ${t("studyScope.setCount", { count: scope.setIds.length })}`
                  : ""}
              {filter === "due_only" ? ` · ${t("studyScope.dueOnly")}` : ""}
            </p>
          </div>
          <div className={styles.headerHud}>{activitySummary}</div>
          <div className={styles.headerActions}>
            <div className={styles.actionMenu} ref={menuContainer}>
              <button
                type="button"
                className={styles.exitButton}
                ref={menuButton}
                aria-label={t("reviewSession.cardActions")}
                aria-expanded={cardAction === "menu" || removing}
                aria-disabled={removing || undefined}
                disabled={undoPending}
                onClick={() => {
                  if (removing) return;
                  setError(null);
                  setCardAction(cardAction === "menu" ? null : "menu");
                }}
              >
                <EllipsisVertical size={20} aria-hidden="true" />
              </button>
              {removing && (
                <div className={styles.menuItems} role="status">
                  <small>{t("reviewSession.removingCard")}</small>
                </div>
              )}
              {cardAction === "menu" && (
                <div className={styles.menuItems}>
                  {wordChatActions(t, card).map(({ label, context }) => (
                    <button
                      key={context.mode}
                      type="button"
                      onClick={() => openCardDialog(context)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={gradeUnsettled}
                    onClick={() => openCardDialog("editor")}
                  >
                    {t("wordSetManager.editCard")}
                  </button>
                  <button
                    type="button"
                    disabled={gradeUnsettled}
                    onClick={() => openCardDialog("move")}
                  >
                    {t("moveWordDialog.moveToAnotherSet")}
                  </button>
                  <button
                    type="button"
                    className={styles.menuDanger}
                    disabled={gradeUnsettled}
                    onClick={() => void removeCard(card)}
                  >
                    {t("wordSetManager.removeFromSet")}
                  </button>
                  {gradeUnsettled && (
                    <small role="status">
                      {t("reviewSession.finishGradeBeforeChanges")}
                    </small>
                  )}
                </div>
              )}
            </div>
            <Link
              className={styles.exitButton}
              href="/anki"
              aria-label={t("reviewSession.endSession")}
              title={t("reviewSession.endSession")}
            >
              <X size={20} aria-hidden="true" />
            </Link>
          </div>
        </header>
        {error && (
          <p className={styles.inlineError} role="alert">
            {t(error.key, error.values)}
          </p>
        )}
        {chat && <WordChatDialog context={chat} onClose={closeCardActions} />}
        {cardAction === "editor" && (
          <StudyCardEditorDialog
            key={card.wordSetItemId}
            setId={card.wordSetId}
            itemId={card.wordSetItemId}
            onSaved={applyEditedNote}
            onCancel={closeCardActions}
          />
        )}
        {cardAction === "move" && (
          <MoveWordDialog
            item={{
              id: card.wordSetItemId,
              original: card.original,
              translation: card.translation,
            }}
            sourceSet={{
              id: card.wordSetId,
              name: card.wordSetName,
              sourceLang: card.sourceLang,
              targetLang: card.targetLang,
            }}
            onMoved={(destination) =>
              applyMovedNote(card.wordSetItemId, destination)
            }
            onClose={closeCardActions}
          />
        )}

        <article
          key={card.presentationId ?? card.id}
          className={styles.card}
          aria-live="polite"
        >
          <div className={styles.exerciseMeta}>
            <p
              className={`${styles.phaseLabel} ${
                newCard ? styles.learningPhase : styles.repeatingPhase
              }`}
            >
              <PhaseIcon size={16} aria-hidden="true" />
              {t(REVIEW_STATE_MESSAGES[card.state.state])}
            </p>
            <p className={styles.exerciseLabel}>{t(template.labelKey)}</p>
          </div>
          <div className={styles.promptSide}>
            <div
              className={`${styles.wordRow} ${
                sourceVisibleOnPrompt && audio ? styles.wordRowWithAudio : ""
              }`}
            >
              {sourceVisibleOnPrompt && audio}
              <h2 lang={promptLanguage}>{card[template.promptField]}</h2>
            </div>
            {template.requiresTyping && !revealed && (
              <div className={styles.typedAnswer}>
                <label htmlFor="study-typed-answer">
                  {t("reviewSession.yourAnswerIn")}{" "}
                  {card.sourceLang.toUpperCase()}
                </label>
                <input
                  id="study-typed-answer"
                  lang={card.sourceLang}
                  type="text"
                  value={typedAnswer}
                  disabled={controlsDisabled}
                  onChange={(event) => setTypedAnswer(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.repeat &&
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.altKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      revealAnswer();
                    }
                  }}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  writingsuggestions="false"
                  aria-describedby="study-typed-answer-help"
                  autoFocus
                />
                <p id="study-typed-answer-help">
                  {t("reviewSession.pressEnterToCheckThenRateYourRecall")}
                </p>
              </div>
            )}
          </div>

          {revealed && (
            <div className={styles.answerWrap}>
              <StudyAnswer
                card={card}
                template={template}
                typedAnswer={typedAnswer}
                answerLanguage={answerLanguage}
                audio={sourceVisibleOnPrompt ? null : audio}
              />
              <StudyDetails
                details={card.details}
                targetLang={card.targetLang}
              />
            </div>
          )}
        </article>
      </div>
      {inspector}
      {failureToast}
    </BottomPanelLayout>
  );
}

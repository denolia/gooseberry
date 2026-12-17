import type { MessageKey } from "@/i18n/messages";
import { FsrsCardState, type FsrsCardStateValue } from "@/lib/review/model";

export type PlantReadinessStage = "seed" | "sprout" | "growing" | "ripe";

export const REVIEW_STATE_MESSAGES: Record<FsrsCardStateValue, MessageKey> = {
  [FsrsCardState.New]: "wordSetManager.new",
  [FsrsCardState.Learning]: "reviewSession.learning",
  [FsrsCardState.Review]: "wordSetManager.review",
  [FsrsCardState.Relearning]: "wordSetManager.relearning",
};

export function reviewCountLabel(reps: number): string {
  if (reps <= 0) return "Fresh";
  return `${reps} ${reps === 1 ? "review" : "reviews"}`;
}

export function isReadyForReview(
  state: FsrsCardStateValue,
  dueAt: string | Date | null,
  now: Date,
): boolean {
  if (state === FsrsCardState.New || !dueAt) return true;
  return new Date(dueAt).getTime() <= now.getTime();
}

export function plantReadinessStage(
  dueCount: number,
  totalCount?: number,
): PlantReadinessStage {
  if (dueCount <= 0) return "seed";
  if (totalCount && dueCount >= totalCount) return "ripe";
  if (dueCount <= 5) return "sprout";
  if (dueCount < 15) return "growing";
  return "ripe";
}

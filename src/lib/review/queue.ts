import { FsrsCardState } from "@/lib/review/model";
import { isExposureSensitive } from "@/lib/review/policy";

type QueueCard = {
  id: string;
  resuming?: boolean;
  state: { state: number; dueAt?: string };
};

export function filterExposedReviewQueue<
  T extends QueueCard & { wordSetItemId: string; templateKey: string },
>(
  cards: T[],
  lastSeen: ReadonlyMap<string, number>,
  dayStart: number,
  preserveDisplayed = false,
): T[] {
  return cards.filter(
    (card, index) =>
      (preserveDisplayed && index === 0) ||
      card.resuming ||
      !isExposureSensitive(card.templateKey, card.state.state) ||
      (lastSeen.get(card.wordSetItemId) ?? -Infinity) < dayStart,
  );
}

export function shouldRefillReviewQueue(
  cards: QueueCard[],
  answeredScheduledCard = false,
): boolean {
  // Refill scheduled reviews early. The server already returns all available
  // new exercises for the current group in practice order.
  if (!cards.length) return true;
  const scheduledCount = cards.filter(
    (card) => card.state.state !== FsrsCardState.New,
  ).length;
  return scheduledCount <= 5 && (scheduledCount > 0 || answeredScheduledCard);
}

// Keep the displayed prompt stable, then put scheduled repetitions ahead of
// new exercises. Stable sorting preserves server round order for new material.
export function mergeReviewQueue<T extends QueueCard>(
  current: T[],
  incoming: T[],
): T[] {
  const existingIds = new Set(current.map(({ id }) => id));
  const cards = [
    ...current,
    ...incoming.filter(({ id }) => !existingIds.has(id)),
  ];
  const displayed = current[0];
  const waiting = displayed ? cards.slice(1) : cards;
  waiting.sort((left, right) => {
    if (!!left.resuming !== !!right.resuming) return left.resuming ? -1 : 1;
    if (left.resuming && right.resuming) return 0;
    const leftNew = left.state.state === FsrsCardState.New;
    const rightNew = right.state.state === FsrsCardState.New;
    if (leftNew !== rightNew) return leftNew ? 1 : -1;
    if (leftNew) return 0;
    return (
      new Date(left.state.dueAt ?? 0).getTime() -
      new Date(right.state.dueAt ?? 0).getTime()
    );
  });
  return displayed ? [displayed, ...waiting] : waiting;
}

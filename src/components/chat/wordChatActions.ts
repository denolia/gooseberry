import dynamic from "next/dynamic";
import { WordChatCard } from "@/app/utils/wordChat";
import type { Translate } from "@/i18n/messages";

export const WordChatDialog = dynamic(() => import("./WordChatDialog"));

export function wordChatActions(
  t: Translate,
  card: {
    original: string;
    translation: string;
    sourceLang?: string;
    targetLang?: string;
  },
) {
  const context = WordChatCard.safeParse({
    word: card.original,
    translation: card.translation,
    sourceLang: card.sourceLang,
    targetLang: card.targetLang,
  });
  if (!context.success) return [];

  return (["ask", "etymology"] as const).map((mode) => ({
    label: t(`wordChat.${mode}`),
    context: { ...context.data, mode },
  }));
}

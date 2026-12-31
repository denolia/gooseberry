import { z } from "zod";
import {
  SourceLanguageCodeOptions,
  TargetLanguageCodeOptions,
} from "@/components/ui/Languages";

export const MAX_QUESTION_LENGTH = 4000;
// Keep six recent exchanges and the new question in each request.
export const MAX_CHAT_MESSAGES = 13;

const question = z.string().trim().min(1).max(MAX_QUESTION_LENGTH);
const message = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("user"), content: question }),
  z.strictObject({
    role: z.literal("assistant"),
    content: z.string().trim().min(1).max(16000),
  }),
]);

export const WordChatCard = z.strictObject({
  word: question,
  translation: z.string().trim().min(1).max(4000),
  sourceLang: z.enum(SourceLanguageCodeOptions),
  targetLang: z.enum(TargetLanguageCodeOptions),
});

export const WordChatRequest = WordChatCard.extend({
  mode: z.enum(["ask", "etymology"]),
  messages: z.array(message).max(MAX_CHAT_MESSAGES + 1),
}).refine(({ mode, messages }) => {
  if (!messages.length) return mode === "etymology";
  return (
    (mode === "etymology" || messages[0].role === "user") &&
    messages.at(-1)?.role === "user" &&
    messages.every((entry, i) => entry.role !== messages[i - 1]?.role)
  );
});

export type ChatMessage = z.infer<typeof message>;
export type WordChatContext = Omit<z.infer<typeof WordChatRequest>, "messages">;

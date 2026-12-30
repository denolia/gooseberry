import { useCallback, useEffect, useRef, useState } from "react";
import { readJsonLines } from "@/app/utils/readJsonLines";
import {
  MAX_CHAT_MESSAGES,
  type ChatMessage,
  type WordChatContext,
} from "@/app/utils/wordChat";
import {
  errorFromResponse,
  MessageError,
  messageFromError,
} from "@/i18n/errors";
import type { UiMessage } from "@/i18n/messages";

type Conversation = {
  messages: ChatMessage[];
  partial?: string;
  error?: UiMessage;
};

export function useWordChat(context: WordChatContext) {
  const etymology = context.mode === "etymology";
  const [draft, setDraft] = useState(etymology ? "" : context.word);
  const [{ messages, partial, error }, setChat] = useState<Conversation>({
    messages: [],
    partial: etymology ? "" : undefined,
  });
  const active = useRef<AbortController | null>(null);

  const request = useCallback(
    async (history: ChatMessage[]) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setChat({ messages: history, partial: "" });
      let answer = "";
      try {
        const recent = history.slice(-MAX_CHAT_MESSAGES);
        // Keep the opening etymology available even in a long conversation.
        if (history.length > recent.length && history[0].role === "assistant")
          recent.unshift(history[0]);
        const response = await fetch("/api/word-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ ...context, messages: recent }),
        });
        if (!response.ok)
          throw errorFromResponse(
            await response.json(),
            "errors.wordChatFailed",
          );
        if (!response.body)
          throw new MessageError("errors.streamingIsUnavailablePleaseTryAgain");

        for await (const event of readJsonLines(response.body)) {
          if (controller.signal.aborted) return;
          if (!event || typeof event !== "object" || !("type" in event)) break;
          if (event.type === "error")
            throw errorFromResponse(event, "errors.wordChatFailed");
          if (event.type === "done" && answer.trim()) {
            setChat({
              messages: [...history, { role: "assistant", content: answer }],
            });
            return;
          }
          if (
            event.type !== "delta" ||
            !("text" in event) ||
            typeof event.text !== "string"
          )
            break;
          answer += event.text;
          setChat({ messages: history, partial: answer });
        }
        throw new MessageError("errors.wordChatInterrupted");
      } catch (cause) {
        if (!controller.signal.aborted) {
          setChat({
            messages: history,
            partial: answer,
            error: messageFromError(cause, "errors.wordChatFailed"),
          });
        }
      } finally {
        active.current = null;
      }
    },
    [context],
  );

  useEffect(() => {
    // Let Strict Mode's initial cleanup cancel the first scheduled call.
    let closed = false;
    if (etymology) {
      queueMicrotask(() => {
        if (!closed) void request([]);
      });
    }
    return () => {
      closed = true;
      active.current?.abort();
    };
  }, [etymology, request]);

  function submit() {
    if (active.current || !draft.trim()) return;
    // Drop an unanswered question if the learner submits a replacement.
    const history = error ? messages.slice(0, -1) : messages;
    void request([...history, { role: "user", content: draft.trim() }]);
    setDraft("");
  }

  return {
    draft,
    setDraft,
    messages,
    partial,
    error,
    busy: partial !== undefined && !error,
    submit,
    retry: () => void request(messages),
  };
}

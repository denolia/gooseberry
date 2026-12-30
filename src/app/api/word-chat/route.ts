import OpenAI from "openai";
import { auth } from "@/auth";
import { WordChatRequest } from "@/app/utils/wordChat";
import { getWordChatPrompt } from "@/app/api/word-chat/getWordChatPrompt";
import { startUsage, finishUsage } from "@/db/usageRepo";
import { countInputWords } from "@/lib/admin/wordCount";
import { getOpenAIConfig } from "@/lib/openai/config";

export const maxDuration = 60;
const { wordChatModel, reasoningEffort } = getOpenAIConfig();

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return Response.json({ errorCode: "errors.unauthorized" }, { status: 401 });
  }
  const input = WordChatRequest.safeParse(
    await request.json().catch(() => null),
  );
  if (!input.success) {
    return Response.json(
      { errorCode: "errors.invalidRequest" },
      { status: 400 },
    );
  }

  const { messages, word } = input.data;
  const usageId = await startUsage({
    userId: session.user.id,
    operation: "word_chat",
    model: wordChatModel,
    inputWords: countInputWords(messages.at(-1)?.content ?? word),
  });
  const cancel = new AbortController();
  const timeout = AbortSignal.timeout(55_000);
  const signal = AbortSignal.any([request.signal, timeout, cancel.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(output) {
      const send = (event: unknown) => {
        if (!cancel.signal.aborted)
          output.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      let completion:
        | OpenAI.Chat.Completions.ChatCompletion
        | OpenAI.Chat.Completions.ChatCompletionChunk
        | undefined;
      let status: "succeeded" | "failed" = "failed";
      try {
        signal.throwIfAborted();
        const client = new OpenAI({ maxRetries: 0 });
        const stream = client.chat.completions.stream(
          {
            model: wordChatModel,
            reasoning_effort: reasoningEffort,
            max_completion_tokens: 1800,
            messages: getWordChatPrompt(input.data),
            stream_options: { include_usage: true },
          },
          { signal },
        );
        stream.on("chunk", (chunk) => {
          if (chunk.usage) completion = chunk;
        });
        stream.on("content.delta", ({ delta }) => {
          if (delta) send({ type: "delta", text: delta });
        });
        completion = await stream.finalChatCompletion();
        const choice = completion.choices[0];
        if (
          choice?.finish_reason === "stop" &&
          choice.message.content?.trim()
        ) {
          status = "succeeded";
        }
      } catch (error) {
        if (!signal.aborted) {
          console.error("Word chat failed", {
            usageId,
            error: error instanceof Error ? error.name : "Unknown error",
          });
        }
      } finally {
        await finishUsage(usageId, status, completion);
        send(
          status === "succeeded"
            ? { type: "done" }
            : {
                type: "error",
                errorCode: timeout.aborted
                  ? "errors.wordChatTimedOut"
                  : "errors.wordChatFailed",
              },
        );
        if (!cancel.signal.aborted) output.close();
      }
    },
    cancel() {
      cancel.abort();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { EventEmitter } from "node:events";
import { loadSourceModule } from "./helpers/sourceModule.mjs";

const card = {
  mode: "ask",
  word: "a far cry",
  translation: "нечто совершенно иное",
  sourceLang: "en",
  targetLang: "ru",
};

function server(userId = "learner") {
  const calls = [];
  const started = [];
  const finished = [];
  const { POST } = loadSourceModule("src/app/api/word-chat/route.ts", {
    "server-only": {},
    "@/auth": { auth: async () => ({ user: { id: userId } }) },
    "@/db/usageRepo": {
      startUsage: async (data) => started.push(data),
      finishUsage: async (_, status, completion) =>
        finished.push({ status, completion }),
    },
    openai: {
      __esModule: true,
      default: class {
        chat = {
          completions: {
            stream({ messages }, { signal }) {
              const stream = new EventEmitter();
              const completion = Promise.withResolvers();
              stream.finalChatCompletion = () => completion.promise;
              signal.addEventListener("abort", () =>
                completion.reject(signal.reason),
              );
              let content = "";
              calls.push({
                messages,
                signal,
                write(delta) {
                  content += delta;
                  stream.emit("content.delta", { delta });
                },
                end(finish_reason = "stop") {
                  completion.resolve({
                    choices: [{ finish_reason, message: { content } }],
                    usage: { prompt_tokens: 60, completion_tokens: 15 },
                  });
                },
              });
              return stream;
            },
          },
        };
      },
    },
  });
  return {
    calls,
    started,
    finished,
    post: (body, signal) =>
      POST(
        new Request("http://localhost/api/word-chat", {
          method: "POST",
          body: JSON.stringify(body),
          signal,
        }),
      ),
  };
}

// Exercise the real chat hook, request validation, stream and decoder together.
function openChat(t, context = card) {
  const api = server();
  const sent = [];
  t.mock.method(globalThis, "fetch", (url, options) => {
    assert.equal(url, "/api/word-chat");
    const body = JSON.parse(options.body);
    sent.push(body);
    return api.post(body, options.signal);
  });
  let cursor = 0;
  const slots = [];
  let onMount;
  const hook = loadSourceModule("src/components/chat/useWordChat.ts", {
    react: {
      useState(initial) {
        const index = cursor++;
        slots[index] ??= initial;
        return [
          slots[index],
          (value) => {
            slots[index] = value;
          },
        ];
      },
      useRef(current) {
        return (slots[cursor++] ??= { current });
      },
      useCallback: (fn) => fn,
      useEffect(effect) {
        onMount = effect;
      },
    },
  });
  function render() {
    cursor = 0;
    return hook.useWordChat(context);
  }
  render();
  // Strict Mode runs mount, cleanup and mount again in development.
  onMount()();
  const close = onMount();
  t.after(close);
  return { ...api, sent, render, close };
}

test("Ask AI waits for edits, streams one answer and retains the card and conversation on follow-up", async (t) => {
  const chat = openChat(t);
  await setImmediate();
  assert.equal(chat.render().draft, card.word);
  assert.equal(chat.sent.length, 0);
  const first = { role: "user", content: "a far cry — how formal is it?" };
  chat.render().setDraft(first.content);
  const { submit } = chat.render();
  submit();
  submit();
  await setImmediate();
  assert.deepEqual(chat.sent, [{ ...card, messages: [first] }]);
  assert.equal(chat.calls.length, 1);
  const call = chat.calls[0];
  assert.match(call.messages[0].content, /Russian/);
  assert.match(call.messages[1].content, /нечто совершенно иное/);
  assert.deepEqual(call.messages.at(-1), first);
  call.write("Обычное ");
  await setImmediate();
  assert.equal(chat.render().partial, "Обычное ");
  assert.equal(chat.render().busy, true);
  call.write("выражение.");
  call.end();
  await setImmediate();
  assert.equal(chat.render().busy, false);
  const next = { role: "user", content: "An example?" };
  chat.render().setDraft(next.content);
  chat.render().submit();
  await setImmediate();
  assert.deepEqual(chat.sent[1], {
    ...card,
    messages: [
      first,
      { role: "assistant", content: "Обычное выражение." },
      next,
    ],
  });
  chat.close();
  await setImmediate();
  assert.ok(chat.calls[1].signal.aborted);
  assert.deepEqual(
    chat.finished.map((entry) => entry.status),
    ["succeeded", "failed"],
  );
  assert.equal(chat.started[1].inputWords, 2);
});

test("Etymology starts once with a private prompt and continues from the visible answer", async (t) => {
  const context = { ...card, mode: "etymology" };
  const chat = openChat(t, context);
  await setImmediate();
  assert.deepEqual(chat.sent, [{ ...context, messages: [] }]);
  assert.equal(chat.render().draft, "");
  assert.equal(chat.started[0].inputWords, 3);
  assert.equal(chat.calls.length, 1);
  const [opening] = chat.calls;
  assert.match(opening.messages[0].content, /etymology/);
  assert.match(opening.messages[1].content, /a far cry/);
  opening.write("О происхождении");
  await setImmediate();
  assert.deepEqual(chat.render().messages, []);
  assert.equal(chat.render().partial, "О происхождении");
  opening.write(" выражения.");
  opening.end();
  await setImmediate();
  const first = { role: "assistant", content: "О происхождении выражения." };
  assert.deepEqual(chat.render().messages, [first]);
  const question = { role: "user", content: "How is it used today?" };
  chat.render().setDraft(question.content);
  chat.render().submit();
  await setImmediate();
  assert.deepEqual(chat.sent[1], { ...context, messages: [first, question] });
  assert.deepEqual(chat.calls[1].messages.slice(-2), [first, question]);
  assert.doesNotMatch(chat.calls[1].messages[0].content, /etymology/);
  chat.calls[1].write("For example…");
  chat.calls[1].end();
  await setImmediate();
  assert.equal(chat.render().messages.length, 3);
});

test("closing immediately cancels the scheduled etymology request", async (t) => {
  const chat = openChat(t, { ...card, mode: "etymology" });
  chat.close();
  await setImmediate();
  assert.equal(chat.sent.length, 0);
});

test("an incomplete answer can be retried without repeating the question or including partial text", async (t) => {
  const chat = openChat(t);
  chat.render().submit();
  await setImmediate();
  chat.calls[0].write("Partial");
  chat.calls[0].end("length");
  await setImmediate();
  assert.ok(chat.render().error);
  assert.equal(chat.finished[0].status, "failed");
  assert.equal(chat.finished[0].completion.usage.completion_tokens, 15);
  chat.render().retry();
  await setImmediate();
  assert.deepEqual(chat.sent[1], chat.sent[0]);
  chat.calls[1].write("Complete");
  chat.calls[1].end();
  await setImmediate();
  assert.deepEqual(chat.render().messages, [
    { role: "user", content: card.word },
    { role: "assistant", content: "Complete" },
  ]);
});

test("signed-out, invalid and oversized chat requests never start a paid call", async () => {
  const user = { role: "user", content: "Why?" };
  const input = { ...card, messages: [user] };
  assert.equal((await server(null).post(input)).status, 401);
  const api = server();
  for (const invalid of [
    { sourceLang: "bad" },
    { mode: "invalid" },
    { messages: [] },
    { messages: [user, user] },
    { messages: [{ role: "assistant", content: "answer" }, user] },
    { messages: [{ role: "system", content: "instructions" }, user] },
    { messages: [{ ...user, content: " " }] },
    { messages: [{ ...user, content: "a".repeat(4001) }] },
  ]) {
    assert.equal((await api.post({ ...input, ...invalid })).status, 400);
  }
  assert.deepEqual(api.started, []);
  assert.deepEqual(api.calls, []);
});

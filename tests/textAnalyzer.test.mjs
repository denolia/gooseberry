import { cardDraft, finnishTranslation } from "./helpers/cardDraft.mjs";
import { readJsonLines } from "../src/app/utils/readJsonLines.ts";
import { TranslationResponseSchema } from "../src/app/utils/translationSchema.ts";
import { messageErrors, i18n } from "./helpers/i18n.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "@typescript/typescript6";
import * as textAnalysis from "../src/app/utils/textAnalysisSchema.ts";
import * as languages from "../src/components/ui/Languages.ts";
import * as readerLibrary from "../src/lib/reader/library.ts";

const SAMPLE = "Berlin ist schön.";
const nextTick = () => new Promise((resolve) => setImmediate(resolve));

function nodes(tree, predicate) {
  if (Array.isArray(tree))
    return tree.flatMap((child) => nodes(child, predicate));
  if (!tree || typeof tree !== "object") return [];
  return [
    ...(predicate(tree) ? [tree] : []),
    ...nodes(tree.props?.children, predicate),
  ];
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  if (tree?.props?.["aria-hidden"]) return "";
  return tree && typeof tree === "object" ? text(tree.props?.children) : "";
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function analysis(expression = "Berlin", tokenIds = [0]) {
  return {
    selection: {
      id: `selection-${tokenIds.join("-")}`,
      tokenIds,
      expression,
      translation: `Translation: ${expression}`,
      kind: tokenIds.length > 1 ? "selection" : "word",
      explanation: "",
      stability: 100,
    },
    constructions: [],
  };
}

function setup(
  t,
  {
    response = async () => Response.json(analysis()),
    documentResponse,
    documents = new Map(),
    initialStorage = new Map(),
    tier = "premium",
  } = {},
) {
  const hooks = [];
  let cursor = 0;
  let effects = [];
  let dirty = false;
  let mounted = true;
  let followOptions;
  let accountId = "user-1";
  let allowDiscard = true;
  const confirmations = [];
  const invalidations = [];
  const pair = {
    currentSourceLanguage: "German",
    currentTargetLanguage: "Russian",
  };
  const sameDeps = (left, right) =>
    left &&
    right &&
    left.length === right.length &&
    left.every((value, index) => Object.is(value, right[index]));
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks))
        hooks[index] = {
          value: typeof initial === "function" ? initial() : initial,
        };
      return [
        hooks[index].value,
        (value) => {
          const next =
            typeof value === "function" ? value(hooks[index].value) : value;
          if (!Object.is(next, hooks[index].value)) {
            hooks[index].value = next;
            dirty = true;
          }
        },
      ];
    },
    useRef(current) {
      const index = cursor++;
      return (hooks[index] ??= { current });
    },
    useId() {
      return `analyzer-${cursor++}`;
    },
    useMemo(callback, deps) {
      const index = cursor++;
      if (!sameDeps(hooks[index]?.deps, deps))
        hooks[index] = { deps, value: callback() };
      return hooks[index].value;
    },
    useCallback(callback, deps) {
      return react.useMemo(() => callback, deps);
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = hooks[index];
      if (!sameDeps(previous?.deps, deps)) {
        hooks[index] = { deps };
        effects.push(() => {
          previous?.cleanup?.();
          hooks[index].cleanup = effect();
        });
      }
    },
  };
  const listeners = new Map();
  const timers = new Map();
  const rafs = [];
  const requests = [];
  const documentRequests = [];
  const navigations = [];
  let timerId = 0;
  let selectedIds = [];
  let tokenElements = [];
  let editorFocuses = 0;
  const readingCalls = [];
  const focusCalls = [];
  const actionEvents = [];
  const audioHandle = {
    readFrom(offset) {
      readingCalls.push(offset);
      actionEvents.push("read");
    },
  };
  const reader = {
    contains: (node) => node === reader || tokenElements.includes(node),
    querySelectorAll: () => tokenElements,
    querySelector(selector) {
      const id = selector.match(/^\[data-token-id="(\d+)"\]$/)?.[1];
      return tokenElements.find((element) => element.dataset.tokenId === id);
    },
  };
  const selection = {
    get isCollapsed() {
      return selectedIds.length === 0;
    },
    rangeCount: 1,
    getRangeAt: () => ({
      commonAncestorContainer: reader,
      intersectsNode: (node) =>
        selectedIds.includes(Number(node.dataset.tokenId)),
    }),
    removeAllRanges() {
      selectedIds = [];
    },
  };
  const addEventListener = (event, listener) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(listener);
  };
  const removeEventListener = (event, listener) =>
    listeners.get(event)?.delete(listener);
  const storage = initialStorage;
  const globals = new Map(
    ["window", "document", "localStorage"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      getSelection: () => selection,
      setTimeout(callback, delay) {
        const id = ++timerId;
        timers.set(id, { callback, delay });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
      requestAnimationFrame: (callback) => rafs.push(callback),
      addEventListener,
      removeEventListener,
      dispatchEvent() {},
      confirm(message) {
        confirmations.push(message);
        return allowDiscard;
      },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { addEventListener, removeEventListener },
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  });
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const request = {
      url,
      options,
      body: options.body ? JSON.parse(options.body) : undefined,
    };
    if (url.startsWith("/api/reader-texts")) {
      documentRequests.push(request);
      if (documentResponse) {
        const response = await documentResponse(
          request,
          documentRequests.length,
        );
        if (response) return response;
      }
      const id = request.body?.id ?? url.split("/").at(-1);
      const existing = documents.get(id);
      const document =
        options.method === "POST"
          ? {
              ...request.body,
              title: readerLibrary.defaultReaderTitle(
                request.body.text,
                request.body.sourceLang,
              ),
              createdAt: "2026-11-11T12:00:00Z",
              updatedAt: "2026-11-11T12:00:00Z",
            }
          : options.method === "PATCH" && existing
            ? { ...existing, ...request.body }
            : existing;
      if (!document)
        return Response.json(
          { errorCode: "errors.readerTextNotFound" },
          { status: 404 },
        );
      documents.set(id, document);
      return Response.json(
        { text: document },
        { status: options.method === "POST" ? 201 : 200 },
      );
    }
    requests.push(request);
    return response(request, requests.length);
  });
  function BottomPanelLayout({ children, panel, label }) {
    return {
      type: "BottomPanelLayout",
      props: {
        children: [
          children,
          { type: "section", props: { "aria-label": label, children: panel } },
        ],
      },
    };
  }
  const jsx = (type, props, key) =>
    type === BottomPanelLayout ? type(props) : { type, props, key };
  const code = ts.transpileModule(
    readFileSync(
      new URL("../src/components/analyzer/TextAnalyzer.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const exports = {};
  new Function("require", "exports", code)((name) => {
    if (name === "@/i18n/errors") return messageErrors;
    if (name === "@/i18n/client") return i18n;
    const dependencies = {
      react,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
      "next/link": { __esModule: true, default: "a" },
      "lucide-react": new Proxy(
        {},
        {
          get: (_target, name) => `lucide:${String(name)}`,
        },
      ),
      "next/navigation": {
        useRouter: () => ({ push: (href) => navigations.push(href) }),
      },
      "next-auth/react": {
        useSession: () => ({
          data: accountId ? { user: { id: accountId, tier } } : null,
          status: accountId ? "authenticated" : "unauthenticated",
        }),
      },
      "@tanstack/react-query": {
        useQueryClient: () => ({
          invalidateQueries: (options) => invalidations.push(options),
        }),
      },
      "@/components/anki/TranslationCard": {
        TranslationCard: "TranslationCard",
      },
      "@/app/utils/cardDraft": cardDraft,
      "@/app/utils/readJsonLines": { readJsonLines },
      "@/app/utils/textAnalysisSchema": textAnalysis,
      "@/app/utils/translationSchema": { TranslationResponseSchema },
      "@/components/ui/Languages": languages,
      "@/components/ui/BottomPanelLayout": { BottomPanelLayout },
      "@/lib/languages/useLanguages": { useLanguages: () => pair },
      "@/lib/languages/languageStore": {
        LanguageStore: {
          getSnapshot: () => pair,
          setLanguages(source, target) {
            pair.currentSourceLanguage = source;
            pair.currentTargetLanguage = target;
            dirty = true;
          },
        },
      },
      "@/lib/reader/library": readerLibrary,
      "./ReaderHistoryDialog": { ReaderHistoryDialog: "ReaderHistoryDialog" },
      "./ReaderAudioPlayer": { ReaderAudioPlayer: "ReaderAudioPlayer" },
      "./AnalyzerPopover": { AnalyzerPopover: "AnalyzerPopover" },
      "./useReadingFollow": {
        useReadingFollow(options) {
          followOptions = options;
        },
      },
      "./TextAnalyzer.module.css": {
        __esModule: true,
        default: new Proxy({}, { get: (_target, name) => name }),
      },
    };
    assert(name in dependencies, `Unexpected dependency ${name}`);
    return dependencies[name];
  }, exports);

  function render() {
    assert(mounted);
    let tree;
    let passes = 0;
    do {
      assert(++passes < 20, "Analyzer effects never settle");
      dirty = false;
      cursor = 0;
      tree = exports.TextAnalyzer();
      tokenElements = nodes(
        tree,
        (node) => node.props?.["data-token-id"] !== undefined,
      ).map((node) => {
        const element = {
          dataset: { tokenId: String(node.props["data-token-id"]) },
          focus(options) {
            focusCalls.push({ id: node.props["data-token-id"], options });
            actionEvents.push("focus");
          },
          closest: () => element,
        };
        return element;
      });
      for (const node of nodes(
        tree,
        (node) => node.props?.ref && typeof node.type === "string",
      )) {
        if (node.type === "textarea")
          node.props.ref.current = {
            focus() {
              editorFocuses++;
            },
          };
        else if (node.type === "ReaderAudioPlayer")
          node.props.ref.current = audioHandle;
        else if (node.props.onMouseUp) node.props.ref.current = reader;
      }
      const pending = effects;
      effects = [];
      pending.forEach((effect) => effect());
    } while (dirty);
    return tree;
  }
  function unmount() {
    if (!mounted) return;
    hooks.forEach((hook) => hook?.cleanup?.());
    mounted = false;
  }
  t.after(() => {
    unmount();
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    requests,
    documentRequests,
    documents,
    confirmations,
    invalidations,
    navigations,
    storage,
    readingCalls,
    focusCalls,
    actionEvents,
    timers,
    listeners,
    render,
    unmount,
    reactivate() {
      for (const hook of hooks) {
        if (hook && Object.hasOwn(hook, "cleanup")) {
          hook.cleanup?.();
          hook.cleanup = undefined;
          hook.deps = undefined;
        }
      }
      return render();
    },
    account(id) {
      accountId = id;
      return render();
    },
    allowDiscard(value) {
      allowDiscard = value;
    },
    history() {
      return nodes(render(), (node) => node.type === "ReaderHistoryDialog")[0];
    },
    get followOptions() {
      return followOptions;
    },
    get editorFocuses() {
      return editorFocuses;
    },
    async ready() {
      render();
      await nextTick();
      render();
    },
    async open(value = SAMPLE) {
      const area = nodes(render(), (node) => node.type === "textarea")[0];
      assert(area, "Missing text editor");
      area.props.onChange({ target: { value } });
      this.button("Open text").props.onClick();
      await nextTick();
      return render();
    },
    button(label) {
      const button = nodes(
        render(),
        (node) =>
          node.type === "button" &&
          (text(node) === label || node.props["aria-label"] === label),
      )[0];
      assert(button, `Missing button ${label}`);
      return button;
    },
    popup() {
      return nodes(render(), (node) => node.type === "AnalyzerPopover")[0];
    },
    tokens() {
      return nodes(
        render(),
        (node) => typeof node.props?.onMouseUp === "function",
      )[0];
    },
    player() {
      return nodes(render(), (node) => node.type === "ReaderAudioPlayer")[0];
    },
    readRange(range) {
      this.player().props.onReadingRangeChange(range);
      return render();
    },
    playbackActive(active) {
      this.player().props.onPlaybackActiveChange(active);
      return render();
    },
    audioAvailable(available) {
      this.player().props.onAvailabilityChange(available);
      return render();
    },
    spoken() {
      return nodes(
        this.tokens(),
        (node) =>
          node.type === "span" &&
          node.props.className?.split(/\s+/).includes("spokenText"),
      );
    },
    select(ids) {
      selectedIds = ids;
    },
    clickWord(id) {
      const token = tokenElements.find(
        (element) => Number(element.dataset.tokenId) === id,
      );
      assert(token, `Missing token ${id}`);
      this.tokens().props.onClick({ target: token });
      return render();
    },
    keyWord(id, key = "Enter") {
      const token = tokenElements.find(
        (element) => Number(element.dataset.tokenId) === id,
      );
      let prevented = false;
      this.tokens().props.onKeyDown({
        target: token,
        key,
        preventDefault() {
          prevented = true;
        },
      });
      assert(prevented);
      return render();
    },
    close() {
      this.popup().props.onClose();
      return render();
    },
    translate() {
      const button = this.button("Translate");
      assert(!button.props.disabled);
      button.props.onClick();
      return render();
    },
    language(source, target = "Russian") {
      pair.currentSourceLanguage = source;
      pair.currentTargetLanguage = target;
      return render();
    },
    fireTimers() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(({ callback }) => callback());
    },
    fireRafs() {
      rafs.splice(0).forEach((callback) => callback());
    },
    async settle() {
      await nextTick();
      return render();
    },
  };
}

test("opened text has one reader, audio in the bottom panel, and Edit text in the footer", async (t) => {
  const ui = setup(t);
  await ui.ready();
  assert.match(
    text(ui.render()),
    /Open a text, then click a word or select a phrase\./,
  );
  assert.equal(
    nodes(ui.render(), (node) => node.type === "BottomPanelLayout").length,
    0,
  );
  const tree = await ui.open();
  const all = nodes(tree, () => true);
  const player = all.find((node) => node.type === "ReaderAudioPlayer");
  const reader = all.find(
    (node) => node.props?.["aria-label"] === "Text reader",
  );
  assert(player && reader);
  assert.equal(player.props.accountId, "user-1");
  const panel = all.find(
    (node) => node.props?.["aria-label"] === "Reader controls",
  );
  assert.equal(
    nodes(panel, (node) => node.type === "ReaderAudioPlayer")[0],
    player,
  );
  assert(all.indexOf(player) > all.indexOf(reader));
  assert.doesNotMatch(
    text(tree),
    /Open a text, then click a word or select a phrase\./,
  );
  assert.equal(
    nodes(reader, (node) => node.type === "ReaderAudioPlayer").length,
    0,
  );
  assert.equal(
    text(tree).split(SAMPLE).length - 1,
    2,
    "A short text appears once as its generated title and once in the reader",
  );
  assert.equal(nodes(tree, (node) => node.type === "textarea").length, 0);
  assert.equal(
    nodes(
      reader,
      (node) => node.type === "button" && text(node) === "Edit text",
    ).length,
    1,
  );
  assert.equal(ui.popup(), undefined);
  ui.button("Edit text").props.onClick();
  ui.render();
  ui.fireRafs();
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    SAMPLE,
  );
  assert.equal(ui.editorFocuses, 1);
});

test("word selection opens actions without analysis and Translate loads in the same anchored popup", async (t) => {
  const pending = deferred();
  const ui = setup(t, { response: () => pending.promise });
  await ui.ready();
  await ui.open();
  ui.clickWord(0);
  assert(ui.popup());
  assert.deepEqual(ui.popup().props.tokenIds, [0]);
  assert.equal(ui.popup().props.focusOnOpen, false);
  assert.equal(ui.popup().props.compact, true);
  assert.equal(ui.requests.length, 0);
  assert(ui.button("Listen"));
  assert(ui.button("Translate"));
  const id = ui.popup().props.id;
  ui.translate();
  assert.equal(ui.popup().props.id, id);
  assert.equal(ui.popup().props.compact, false);
  assert.match(text(ui.popup()), /Checking the selected words/);
  assert.deepEqual(ui.requests[0].body.selectedTokenIds, [0]);
  ui.close();
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(ui.popup(), undefined);
  pending.resolve(Response.json(analysis()));
  await ui.settle();
  assert.equal(
    ui.popup(),
    undefined,
    "A late response must not reopen the closed popup",
  );
  ui.clickWord(0);
  assert.equal(
    ui.requests.length,
    1,
    "Reopening actions must not analyze automatically",
  );
  ui.translate();
  assert.equal(
    ui.requests.length,
    2,
    "A cancelled result must not become cached analysis",
  );
});

test("a newer word selection cannot be replaced by an older late success", async (t) => {
  const older = deferred();
  const ui = setup(t, {
    response: (_request, index) =>
      index === 1 ? older.promise : Response.json(analysis("schön", [4])),
  });
  await ui.ready();
  await ui.open();
  ui.clickWord(0);
  ui.translate();
  ui.clickWord(4);
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(ui.requests.length, 1);
  assert(ui.button("Translate"));
  older.resolve(Response.json(analysis("Berlin", [0])));
  await ui.settle();
  assert.deepEqual(ui.popup().props.tokenIds, [4]);
  assert(ui.button("Translate"));
  assert.doesNotMatch(text(ui.popup()), /Translation: Berlin/);
  ui.translate();
  await ui.settle();
  assert.match(text(ui.popup()), /Translation: schön/);
  assert.doesNotMatch(text(ui.popup()), /Translation: Berlin/);
});

test("native phrase selection opens actions for every selected word and suppresses the following click", async (t) => {
  const ui = setup(t, {
    response: () => Response.json(analysis("Berlin ist", [0, 2])),
  });
  await ui.ready();
  await ui.open();
  ui.readRange({ start: 0, end: SAMPLE.length });
  ui.select([0, 2]);
  ui.tokens().props.onMouseUp();
  await ui.settle();
  assert.equal(ui.requests.length, 0);
  assert.deepEqual(ui.popup().props.tokenIds, [0, 2]);
  assert.equal(ui.spoken().map(text).join(""), SAMPLE);
  ui.clickWord(0);
  assert.equal(ui.requests.length, 0);
  assert.deepEqual(ui.popup().props.tokenIds, [0, 2]);
  ui.translate();
  assert.equal(ui.requests.length, 1);
  assert.deepEqual(ui.requests[0].body.selectedTokenIds, [0, 2]);
  ui.fireTimers();
});

test("delayed touch selection opens only actions until Translate is explicitly chosen", async (t) => {
  const ui = setup(t, {
    response: () => Response.json(analysis("Berlin ist", [0, 2])),
  });
  await ui.ready();
  await ui.open();
  ui.select([0, 2]);
  ui.tokens().props.onTouchEnd();
  assert.equal(ui.popup(), undefined);
  assert.equal(ui.requests.length, 0);
  assert.equal([...ui.timers.values()][0].delay, 450);
  ui.fireTimers();
  ui.render();
  assert.deepEqual(ui.popup().props.tokenIds, [0, 2]);
  assert.equal(ui.popup().props.compact, true);
  assert.equal(ui.requests.length, 0);
  ui.translate();
  assert.deepEqual(ui.requests[0].body.selectedTokenIds, [0, 2]);
  await ui.settle();
  assert.match(text(ui.popup()), /Translation: Berlin ist/);
});

test("keyboard word activation requests popover focus and exposes dialog relationships", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  ui.keyWord(0);
  assert.equal(ui.requests.length, 0);
  assert(ui.button("Translate"));
  assert.equal(ui.popup().props.focusOnOpen, true);
  const token = nodes(
    ui.render(),
    (node) => node.props?.["data-token-id"] === 0,
  )[0];
  assert.equal(token.props["aria-haspopup"], "dialog");
  assert.equal(token.props["aria-expanded"], true);
  assert.equal(token.props["aria-controls"], ui.popup().props.id);
});

test("changing the language pair closes the popup, cancels selection timers, and invalidates results", async (t) => {
  const pending = deferred();
  const ui = setup(t, { response: () => pending.promise });
  await ui.ready();
  await ui.open();
  ui.clickWord(0);
  ui.translate();
  ui.tokens().props.onTouchEnd();
  assert.equal(ui.timers.size, 1);
  ui.language("Finnish");
  assert.equal(ui.popup(), undefined);
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(ui.timers.size, 0);
  pending.resolve(Response.json(analysis()));
  await ui.settle();
  assert.equal(ui.popup(), undefined);
  ui.clickWord(0);
  assert.equal(ui.requests.length, 1);
  ui.translate();
  assert.equal(ui.requests.at(-1).body.sourceLanguage, "Finnish");
});

test("Edit text closes analysis and clears delayed touch selection before showing the editor", async (t) => {
  const pending = deferred();
  const ui = setup(t, { response: () => pending.promise });
  await ui.ready();
  await ui.open();
  ui.clickWord(0);
  ui.translate();
  ui.tokens().props.onTouchEnd();
  ui.button("Edit text").props.onClick();
  ui.render();
  assert.equal(ui.popup(), undefined);
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(ui.timers.size, 0);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea").length,
    1,
  );
  pending.resolve(Response.json(analysis()));
  await ui.settle();
  assert.equal(ui.popup(), undefined);
});

test("reopening a successful selection shows actions and reuses analysis only after explicit Translate", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  ui.clickWord(0);
  ui.translate();
  await ui.settle();
  ui.close();
  ui.clickWord(0);
  assert.equal(ui.requests.length, 1);
  assert(ui.button("Translate"));
  assert.doesNotMatch(text(ui.popup()), /Translation: Berlin/);
  ui.translate();
  assert.equal(ui.requests.length, 1);
  assert.match(text(ui.popup()), /Translation: Berlin/);
});

test("sentence highlighting uses exact UTF-16 positions for repeated text, including spaces and punctuation", async (t) => {
  const ui = setup(t);
  const value = "🫐 Hallo Welt! Hallo Welt!";
  await ui.ready();
  await ui.open(value);
  const before = nodes(
    ui.tokens(),
    (node) => node.props?.["data-token-id"] !== undefined,
  ).map((node) => ({ id: node.props["data-token-id"], text: text(node) }));
  const secondStart = value.lastIndexOf("Hallo Welt!");
  ui.readRange({ start: secondStart, end: value.length });
  assert.equal(ui.spoken().map(text).join(""), "Hallo Welt!");
  const highlightedWords = ui
    .spoken()
    .filter((node) => node.props["data-token-id"] !== undefined);
  const words = textAnalysis
    .tokenizeText(value, "de")
    .filter((token) => token.isWord);
  assert.deepEqual(
    highlightedWords.map((node) => node.props["data-token-id"]),
    words.slice(2).map((token) => token.id),
  );
  assert.deepEqual(
    ui
      .spoken()
      .filter((node) => node.props["data-token-id"] === undefined)
      .map(text),
    [" ", "!"],
  );
  const after = nodes(
    ui.tokens(),
    (node) => node.props?.["data-token-id"] !== undefined,
  ).map((node) => ({ id: node.props["data-token-id"], text: text(node) }));
  assert.deepEqual(
    after,
    before,
    "Speech highlighting must not change API token IDs or anchor spans",
  );
  assert.equal(text(ui.tokens()), value);
});

test("reading highlight survives selection rerenders and coexists with the selected word and popover", async (t) => {
  const pending = deferred();
  const ui = setup(t, { response: () => pending.promise });
  const value = "Berlin ist schön. Noch ein Satz.";
  await ui.ready();
  await ui.open(value);
  const callback = ui.player().props.onReadingRangeChange;
  ui.readRange({ start: 0, end: value.indexOf(" Noch") });
  ui.clickWord(0);
  assert.equal(ui.player().props.onReadingRangeChange, callback);
  assert.equal(
    ui.spoken().map(text).join(""),
    "Berlin ist schön.",
    "An unrelated rerender while paused must preserve the sentence",
  );
  const firstWord = nodes(
    ui.tokens(),
    (node) => node.props?.["data-token-id"] === 0,
  )[0];
  assert(firstWord.props.className.split(/\s+/).includes("selectedToken"));
  assert(firstWord.props.className.split(/\s+/).includes("spokenText"));
  assert.deepEqual(ui.popup().props.tokenIds, [0]);
  assert.equal(ui.requests.length, 0);
  ui.translate();
  assert.deepEqual(ui.requests[0].body.selectedTokenIds, [0]);
  ui.readRange({ start: value.indexOf("Noch"), end: value.length });
  assert.equal(ui.spoken().map(text).join(""), "Noch ein Satz.");
  assert.deepEqual(
    ui.popup().props.tokenIds,
    [0],
    "Advancing speech must not move the translation selection",
  );
  ui.readRange(null);
  assert.equal(ui.spoken().length, 0);
  assert.deepEqual(
    ui.popup().props.tokenIds,
    [0],
    "Stopping speech must not close word analysis",
  );
  pending.resolve(Response.json(analysis()));
  await ui.settle();
});

test("changing source language or text immediately ignores sentence ranges from the previous input", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  const oldCallback = ui.player().props.onReadingRangeChange;
  ui.readRange({ start: 0, end: SAMPLE.length });
  assert.equal(ui.spoken().map(text).join(""), SAMPLE);
  ui.language("Finnish");
  assert.equal(ui.spoken().length, 0);
  oldCallback({ start: 0, end: SAMPLE.length });
  ui.render();
  assert.equal(
    ui.spoken().length,
    0,
    "A stale German callback must not highlight Finnish playback",
  );
  ui.readRange({ start: 0, end: SAMPLE.length });
  assert.equal(ui.spoken().map(text).join(""), SAMPLE);
  const previousTextCallback = ui.player().props.onReadingRangeChange;
  ui.button("Edit text").props.onClick();
  ui.render();
  await ui.open("Ein ganz anderer längerer Text.");
  assert.equal(ui.spoken().length, 0);
  previousTextCallback({ start: 0, end: SAMPLE.length });
  ui.render();
  assert.equal(
    ui.spoken().length,
    0,
    "A stale range must not paint a replacement text",
  );
});

test("null and invalid reading ranges clear sentence highlighting", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  for (const range of [
    null,
    { start: -1, end: 5 },
    { start: 5, end: 5 },
    { start: 9, end: 4 },
    { start: 0, end: SAMPLE.length + 1 },
  ]) {
    ui.readRange({ start: 0, end: SAMPLE.length });
    assert(ui.spoken().length > 0);
    ui.readRange(range);
    assert.equal(ui.spoken().length, 0);
  }
});

test("reading follow receives exact token offsets and pauses or suspends without clearing the blue sentence", async (t) => {
  const ui = setup(t);
  const value = "🫐 Hallo Welt! Noch ein Satz.";
  await ui.ready();
  assert.equal(ui.followOptions.suspended, true);
  await ui.open(value);
  const spans = nodes(ui.tokens(), (node) => node.type === "span");
  let offset = 0;
  for (const span of spans) {
    assert.equal(span.props["data-text-start"], offset);
    offset += text(span).length;
    assert.equal(span.props["data-text-end"], offset);
  }
  assert.equal(offset, value.length);
  assert.equal(ui.followOptions.suspended, false);
  const range = { start: 0, end: value.indexOf(" Noch") };
  ui.readRange(range);
  ui.playbackActive(true);
  assert.deepEqual(ui.followOptions.range, range);
  assert.equal(ui.followOptions.active, true);
  ui.playbackActive(false);
  assert.equal(ui.followOptions.active, false);
  assert.equal(ui.spoken().map(text).join(""), "🫐 Hallo Welt!");
  const wordId = spans.find((span) => text(span) === "Hallo").props[
    "data-token-id"
  ];
  ui.clickWord(wordId);
  assert.equal(ui.followOptions.suspended, true);
  assert.deepEqual(ui.followOptions.range, range);
  ui.close();
  assert.equal(ui.followOptions.suspended, false);
  ui.button("Edit text").props.onClick();
  ui.render();
  assert.equal(ui.followOptions.suspended, true);
  assert.equal(ui.spoken().map(text).join(""), "🫐 Hallo Welt!");
  ui.language("Finnish");
  assert.equal(
    ui.followOptions.range,
    null,
    "An old source-language range must not drive automatic scrolling",
  );
});

test("selection Listen waits for audio readiness then closes actions and reads the earliest UTF-16 offset without analysis", async (t) => {
  const ui = setup(t);
  const value = "🫐 Hallo Welt! Hallo Welt!";
  await ui.ready();
  await ui.open(value);
  const secondStart = value.lastIndexOf("Hallo Welt!");
  const selectedWords = nodes(
    ui.tokens(),
    (node) =>
      node.props?.["data-token-id"] !== undefined &&
      node.props["data-text-start"] >= secondStart,
  );
  const selectedIds = selectedWords.map((node) => node.props["data-token-id"]);
  ui.select([...selectedIds].reverse());
  ui.tokens().props.onMouseUp();
  ui.render();
  assert.equal(ui.requests.length, 0);
  assert.equal(ui.popup().props.compact, true);
  const unavailable = ui.button("Listen");
  assert.equal(unavailable.props.disabled, true);
  assert.match(unavailable.props.title, /Loading audio settings/);
  unavailable.props.onClick();
  assert.deepEqual(ui.readingCalls, []);
  assert(ui.popup(), "The unavailable action must leave the action menu open");

  ui.audioAvailable(true);
  assert.equal(ui.button("Listen").props.disabled, false);
  ui.fireTimers();
  ui.tokens().props.onTouchEnd();
  assert(ui.timers.size > 0);
  ui.button("Listen").props.onClick();
  assert.deepEqual(
    ui.readingCalls,
    [secondStart],
    "Invoke the reader within the click, using original UTF-16 positions",
  );
  assert.deepEqual(ui.actionEvents, ["focus", "read"]);
  assert.deepEqual(ui.focusCalls, [
    { id: selectedIds[0], options: { preventScroll: true } },
  ]);
  assert.equal(
    ui.requests.length,
    0,
    "Listen must never request translation analysis",
  );
  assert.equal(ui.timers.size, 0);
  assert.equal(ui.popup(), undefined);
  assert.equal(ui.followOptions.suspended, false);
  await ui.settle();
  assert.equal(ui.popup(), undefined);
});

test("Reader prepares the same Finnish note as Translate from the streamed result", async (t) => {
  const ui = setup(t, {
    response: ({ url }) =>
      url === "/api/translate"
        ? Response.json({ type: "result", response: finnishTranslation })
        : Response.json(analysis(finnishTranslation.original, [0, 2])),
  });
  await ui.ready();
  ui.language("Finnish", "Russian");
  await ui.open("mä oon kotona.");
  ui.select([0, 2]);
  ui.tokens().props.onMouseUp();
  await ui.settle();
  ui.translate();
  await ui.settle();
  const card = nodes(ui.popup(), (node) => node.type === "TranslationCard")[0];
  const draft = await card.props.prepareCard();
  assert.deepEqual(draft, cardDraft.noteFromTranslation(finnishTranslation));
  assert.equal(draft.studyExampleIndex, 0);
  assert.deepEqual(draft.examplePairs, finnishTranslation.example_usage);
});

test("Translate and Retry are explicit, results have only the card translation action, and reselection returns to actions", async (t) => {
  const ui = setup(t, {
    response: (_request, index) =>
      index === 1
        ? Response.json(
            { errorCode: "errors.couldNotAnalyzeThisSelectionPleaseTryAgain" },
            { status: 503 },
          )
        : Response.json(analysis()),
  });
  await ui.ready();
  await ui.open();
  ui.audioAvailable(true);
  ui.keyWord(0);
  assert.equal(ui.requests.length, 0);
  const id = ui.popup().props.id;
  ui.translate();
  await ui.settle();
  assert.match(text(ui.popup()), /Could not analyze this selection/);
  assert.equal(ui.popup().props.id, id);
  assert.equal(
    nodes(
      ui.popup(),
      (node) => node.type === "button" && text(node) === "Listen",
    ).length,
    0,
  );
  assert.equal(ui.requests.length, 1);
  ui.button("Retry analysis").props.onClick();
  await ui.settle();
  assert.match(text(ui.popup()), /Translation: Berlin/);
  assert.equal(ui.requests.length, 2);
  assert.equal(ui.popup().props.id, id);
  assert.equal(
    nodes(
      ui.popup(),
      (node) =>
        node.type === "button" && /Listen|Open in Translation/.test(text(node)),
    ).length,
    0,
  );
  const card = nodes(ui.popup(), (node) => node.type === "TranslationCard")[0];
  assert.deepEqual(
    card.props.actions.map((action) => action.label),
    ["Open in Translation"],
  );
  card.props.actions[0].onSelect();
  assert.equal(ui.storage.get("translationDraft"), "Berlin");
  assert.deepEqual(ui.navigations, ["/"]);
  ui.clickWord(0);
  assert.equal(ui.requests.length, 2);
  assert.equal(ui.popup().props.compact, true);
  assert.doesNotMatch(text(ui.popup()), /Translation: Berlin/);
  ui.audioAvailable(false);
  assert.equal(ui.button("Listen").props.disabled, true);
  ui.button("Listen").props.onClick();
  assert.deepEqual(ui.readingCalls, []);
  assert(ui.popup());
  ui.audioAvailable(true);
  ui.button("Listen").props.onClick();
  assert.deepEqual(ui.readingCalls, [0]);
  assert.equal(ui.popup(), undefined);
});

test("free accounts keep translation and a Premium notice but cannot read from the selected sentence", async (t) => {
  const ui = setup(t, { tier: "free" });
  await ui.ready();
  await ui.open();
  ui.audioAvailable(true);
  ui.clickWord(0);
  assert.equal(ui.requests.length, 0);
  const action = ui.button("Listen");
  assert.equal(action.props.disabled, true);
  assert.equal(action.props.title, "Available with Premium");
  assert.equal(
    nodes(
      ui.popup(),
      (node) => node.type === "a" && node.props.href === "/profile",
    ).some((node) => text(node) === "Premium"),
    true,
  );
  action.props.onClick();
  assert.deepEqual(ui.readingCalls, []);
  assert.deepEqual(ui.focusCalls, []);
  assert(ui.popup());
  ui.translate();
  await ui.settle();
  assert.equal(ui.requests.length, 1);
  assert.match(text(ui.popup()), /Translation: Berlin/);
});

test("saving a new reader text persists it before opening and prevents duplicate submissions", async (t) => {
  const pending = deferred();
  const ui = setup(t, { documentResponse: () => pending.promise });
  await ui.ready();
  const area = nodes(ui.render(), (node) => node.type === "textarea")[0];
  area.props.onChange({ target: { value: SAMPLE } });
  const open = ui.button("Open text").props.onClick;
  open();
  open();
  assert.equal(ui.documentRequests.length, 1);
  assert.equal(ui.documentRequests[0].options.method, "POST");
  assert(ui.button("Saving…").props.disabled);
  assert.equal(
    ui.player(),
    undefined,
    "A save must be acknowledged before the reader opens",
  );
  const body = ui.documentRequests[0].body;
  pending.resolve(
    Response.json(
      { text: { ...body, title: "My saved text" } },
      { status: 201 },
    ),
  );
  await ui.settle();
  assert.equal(text(ui.tokens()), SAMPLE);
  assert.match(text(ui.render()), /Saved to history/);
  assert.deepEqual(ui.invalidations, [{ queryKey: ["readerTexts", "user-1"] }]);
  const cache = JSON.parse(ui.storage.get("readerDraft:v1:user-1"));
  assert.equal(
    cache.text,
    "",
    "Saved content is loaded from the database rather than a local history",
  );
  assert.equal(
    cache.draftId,
    undefined,
    "A new draft after reload must not overwrite the last saved text",
  );
});

test("a failed save preserves the draft and retries with the same identity", async (t) => {
  const ui = setup(t, {
    documentResponse: (_request, attempt) =>
      attempt === 1
        ? Response.json(
            { errorCode: "errors.readerStorageFailed" },
            { status: 503 },
          )
        : undefined,
  });
  await ui.ready();
  await ui.open();
  assert.match(text(ui.render()), /Could not access your saved texts/);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    SAMPLE,
  );
  assert.equal(ui.player(), undefined);
  const originalId = ui.documentRequests[0].body.id;
  assert.equal(
    JSON.parse(ui.storage.get("readerDraft:v1:user-1")).draftId,
    originalId,
  );
  ui.button("Open text").props.onClick();
  await ui.settle();
  assert.equal(ui.documentRequests[1].body.id, originalId);
  assert.equal(text(ui.tokens()), SAMPLE);
  assert.equal(ui.documents.size, 1);
});

test("editing and renaming retain the saved identity and preserve a custom title", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  const id = ui.documentRequests[0].body.id;
  ui.button("Rename text").props.onClick();
  const input = nodes(
    ui.render(),
    (node) => node.props?.["aria-label"] === "Text title",
  )[0];
  input.props.onChange({ target: { value: "My story" } });
  const form = nodes(ui.render(), (node) => node.type === "form")[0];
  await form.props.onSubmit({ preventDefault() {} });
  await ui.settle();
  assert.deepEqual(ui.documentRequests[1].body, { title: "My story" });
  assert.equal(ui.documentRequests[1].url, `/api/reader-texts/${id}`);
  ui.button("Edit text").props.onClick();
  await ui.open("Eine geänderte Geschichte.");
  assert.equal(ui.documentRequests[2].options.method, "PATCH");
  assert.equal(ui.documentRequests[2].url, `/api/reader-texts/${id}`);
  assert.equal(ui.documents.size, 1);
  assert.equal(ui.documents.get(id).title, "My story");
  assert.match(text(ui.render()), /My story/);
});

test("history opens a saved text from the server, restores its languages and clears old analysis and playback", async (t) => {
  const pending = deferred();
  const ui = setup(t, { response: () => pending.promise });
  const secondId = crypto.randomUUID();
  ui.documents.set(secondId, {
    id: secondId,
    title: "Finnish story",
    text: "Tämä on toinen tarina.",
    sourceLang: "fi",
    targetLang: "ru",
  });
  await ui.ready();
  await ui.open();
  ui.readRange({ start: 0, end: SAMPLE.length });
  ui.playbackActive(true);
  ui.clickWord(0);
  ui.translate();
  const previousPlayerKey = ui.player().key;
  ui.button("History").props.onClick();
  assert.equal(ui.popup(), undefined);
  assert.equal(ui.history().props.accountId, "user-1");
  await ui.history().props.onOpen(secondId);
  await ui.settle();
  assert.equal(ui.history(), undefined);
  assert.equal(ui.requests[0].options.signal.aborted, true);
  assert.equal(text(ui.tokens()), "Tämä on toinen tarina.");
  assert.equal(ui.player().props.sourceLanguage, "fi");
  assert.notEqual(ui.player().key, previousPlayerKey);
  assert.equal(ui.spoken().length, 0);
  assert.equal(ui.followOptions.active, false);
  pending.resolve(Response.json(analysis()));
  await ui.settle();
  assert.equal(ui.popup(), undefined);
  ui.clickWord(0);
  ui.translate();
  assert.equal(ui.requests.at(-1).body.sourceLanguage, "Finnish");
  assert.equal(ui.requests.at(-1).body.targetLanguage, "Russian");
});

test("New text protects unsaved edits and creates an independent entry after confirmation", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  ui.button("Edit text").props.onClick();
  nodes(ui.render(), (node) => node.type === "textarea")[0].props.onChange({
    target: { value: "Unsaved edit" },
  });
  ui.button("History").props.onClick();
  ui.allowDiscard(false);
  ui.history().props.onNew();
  assert(ui.history());
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    "Unsaved edit",
  );
  ui.allowDiscard(true);
  ui.history().props.onNew();
  assert.equal(ui.history(), undefined);
  assert.equal(ui.player(), undefined);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    "",
  );
  await ui.open("A second independent story.");
  assert.equal(ui.documentRequests.at(-1).options.method, "POST");
  assert.equal(ui.documents.size, 2);
  assert.equal(ui.confirmations.length, 2);
});

test("deleting the active text clears the reader while keeping history open", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  ui.button("History").props.onClick();
  ui.history().props.onDeleted(ui.documentRequests[0].body.id);
  ui.render();
  assert(ui.history());
  assert.equal(ui.player(), undefined);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    "",
  );
  assert.equal(ui.history().props.activeId, undefined);
});

test("account changes cancel document requests and reject late results from the previous account", async (t) => {
  const pending = deferred();
  const ui = setup(t, { documentResponse: () => pending.promise });
  await ui.ready();
  await ui.open();
  const original = ui.documentRequests[0];
  ui.account("user-2");
  assert.equal(original.options.signal.aborted, true);
  pending.resolve(
    Response.json({ text: { ...original.body, title: "Private story" } }),
  );
  await ui.settle();
  assert.equal(ui.player(), undefined);
  assert.doesNotMatch(text(ui.render()), /Private story/);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    "",
  );
  ui.account("user-1");
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    SAMPLE,
    "Each account keeps its own unsaved draft",
  );
});

test("the old local text is offered as an unsaved draft and is saved only after Open text", async (t) => {
  const storage = new Map([
    [
      "textAnalyzerState:v2",
      JSON.stringify({
        text: SAMPLE,
        readerText: SAMPLE,
        sourceLanguage: "German",
        targetLanguage: "Russian",
      }),
    ],
  ]);
  const ui = setup(t, { initialStorage: storage });
  await ui.ready();
  assert.equal(ui.documentRequests.length, 0);
  assert.equal(ui.player(), undefined);
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    SAMPLE,
  );
  assert(!storage.has("textAnalyzerState:v2"));
  ui.button("Open text").props.onClick();
  await ui.settle();
  assert.equal(ui.documentRequests.length, 1);
  assert.equal(ui.documents.size, 1);
});

test("returning to the reader tab reconnects effects without resetting the open saved text", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  const before = ui.documentRequests[0].body.id;
  ui.reactivate();
  await ui.settle();
  assert.equal(text(ui.tokens()), SAMPLE);
  assert.equal(ui.documentRequests.length, 1);
  assert.match(text(ui.render()), /Saved to history/);
  ui.button("History").props.onClick();
  assert.equal(ui.history().props.activeId, before);
});

test("starting again after a fresh account mount creates a new text without overwriting history", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  const firstId = ui.documentRequests[0].body.id;
  ui.account(null);
  ui.account("user-1");
  assert.equal(ui.player(), undefined);
  await ui.open("A new story after reloading.");
  assert.equal(ui.documentRequests.at(-1).options.method, "POST");
  assert.notEqual(ui.documentRequests.at(-1).body.id, firstId);
  assert.equal(ui.documents.size, 2);
  assert.equal(ui.documents.get(firstId).text, SAMPLE);
});

test("restoring an unsaved edit keeps the database identity of its saved text", async (t) => {
  const ui = setup(t);
  await ui.ready();
  await ui.open();
  const firstId = ui.documentRequests[0].body.id;
  ui.button("Edit text").props.onClick();
  nodes(ui.render(), (node) => node.type === "textarea")[0].props.onChange({
    target: { value: "My unfinished edit." },
  });
  ui.render();
  ui.account(null);
  ui.account("user-1");
  assert.equal(
    nodes(ui.render(), (node) => node.type === "textarea")[0].props.value,
    "My unfinished edit.",
  );
  ui.button("Open text").props.onClick();
  await ui.settle();
  assert.equal(ui.documentRequests.at(-1).options.method, "PATCH");
  assert.equal(ui.documentRequests.at(-1).url, `/api/reader-texts/${firstId}`);
  assert.equal(ui.documents.size, 1);
  assert.equal(ui.documents.get(firstId).text, "My unfinished edit.");
});

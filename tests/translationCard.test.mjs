import { loadSource, messageErrors, i18n } from "./helpers/i18n.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "@typescript/typescript6";
import * as note from "../src/lib/vocabulary/note.ts";
import { cardDraft, finnishTranslation } from "./helpers/cardDraft.mjs";

const noteClient = loadSource(
  new URL("../src/components/anki/noteClient.ts", import.meta.url),
  {
    "@/app/utils/cardDraft": cardDraft,
  },
);
const compile = (name) =>
  ts.transpileModule(
    readFileSync(
      new URL(`../src/components/anki/${name}.tsx`, import.meta.url),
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
const code = compile("TranslationCard");
const pickerCode = compile("WordSetPicker");
const errorCode = compile("NoteSaveError");

function nodes(tree, predicate) {
  if (Array.isArray(tree))
    return tree.flatMap((node) => nodes(node, predicate));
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
const nextTick = () => new Promise((resolve) => setImmediate(resolve));
const readerActions = (onSelect = () => {}) => [
  { label: "Open in Translation", onSelect },
];

function setup(t, props = {}, queryOverrides = {}, geometry = {}) {
  const hooks = [];
  const listeners = new Map();
  const windowListeners = new Map();
  const frames = new Map();
  const memory = new Map();
  const requests = [];
  const responses = [];
  const focused = [];
  const refElements = new Map();
  let refs = new Set();
  let cursor = 0;
  let effects = [];
  let dirty = false;
  let tree;
  let frameId = 0;
  const currentProps = {
    response: {
      original: "Haus",
      translation: "дом",
      type: "noun",
      content_kind: "word",
      details: {},
      example_usage: [{ sample: "Ein Haus.", translation: "Дом." }],
    },
    sourceLang: "de",
    targetLang: "ru",
    children: "Translated meaning",
    ...props,
  };
  const query = {
    data: [
      { id: "set-1", name: "German", sourceLang: "de", targetLang: "ru" },
      { id: "set-2", name: "Travel", sourceLang: "de", targetLang: "ru" },
    ],
    isPending: false,
    error: null,
    refetch: async () => {},
    ...queryOverrides,
  };
  const client = {
    setQueryData(_key, updater) {
      query.data = updater(query.data);
    },
    invalidateQueries() {},
  };
  const sameDeps = (left, right) =>
    left &&
    right &&
    left.length === right.length &&
    left.every((value, index) => Object.is(value, right[index]));
  const react = {
    useState(initial) {
      const index = cursor++;
      hooks[index] ??= {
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
      return (hooks[cursor++] ??= { current });
    },
    useId() {
      return `card-${cursor++}`;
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
  react.useLayoutEffect = react.useEffect;
  const fakeDocument = {
    activeElement: null,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
    },
  };
  const storage = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
  };
  const fakeWindow = {
    localStorage: storage,
    innerWidth: 320,
    innerHeight: 450,
    ...geometry,
    requestAnimationFrame(callback) {
      const id = ++frameId;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    addEventListener(type, listener) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      windowListeners.get(type)?.delete(listener);
    },
    dispatch(type, event) {
      for (const listener of [...(windowListeners.get(type) ?? [])])
        listener(event);
    },
  };
  const globals = new Map(
    ["window", "document", "localStorage"].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: fakeDocument,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: fakeWindow,
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push({
      url,
      options,
      body: options.body && JSON.parse(options.body),
    });
    if (responses.length) return responses.shift();
    if (url === "/api/word-sets")
      return Response.json({
        wordSet: {
          id: "new-set",
          name: "New",
          sourceLang: "de",
          targetLang: "ru",
        },
      });
    const body = JSON.parse(options.body);
    return Response.json({
      item: { ...(body.card ?? body), id: "item-1", contentRevision: 4 },
    });
  });
  const exports = {};
  const picker = {};
  const saveError = {};
  const jsx = (type, props) =>
    type === picker.WordSetPicker || type === saveError.NoteSaveError
      ? type(props)
      : { type, props };
  function componentDependency(name) {
    if (name === "@/i18n/errors") return messageErrors;
    if (name === "@/i18n/client") return i18n;
    if (name === "react") return react;
    if (name === "./noteClient") return noteClient;
    if (name === "react/jsx-runtime")
      return { jsx, jsxs: jsx, Fragment: "fragment" };
    if (name.endsWith(".module.css")) return { default: {} };
    throw new Error(`Unexpected component import ${name}`);
  }
  new Function("require", "exports", pickerCode)(componentDependency, picker);
  new Function("require", "exports", errorCode)(componentDependency, saveError);
  new Function("require", "exports", code)((name) => {
    if (name === "@/i18n/errors") return messageErrors;
    if (name === "@/i18n/client") return i18n;
    const dependencies = {
      react,
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
      "@tanstack/react-query": {
        useQuery: () => query,
        useQueryClient: () => client,
      },
      "next-auth/react": {
        useSession: () => ({ data: { user: { id: "user-1" } } }),
      },
      "next/link": { __esModule: true, default: "a" },
      "lucide-react": { Ellipsis: "ellipsis-icon" },
      "@/lib/vocabulary/note": note,
      "@/app/utils/cardDraft": cardDraft,
      "./CardEditor": { CardEditor: "CardEditor" },
      "./useWordSets": { useWordSets: () => query },
      "./WordSetPicker": picker,
      "./NoteSaveError": saveError,
      "./noteClient": noteClient,
      "./TranslationCard.module.css": { default: {} },
    };
    assert(name in dependencies, `Unexpected import ${name}`);
    return dependencies[name];
  }, exports);
  function attach(tree, parent, nextRefs) {
    if (Array.isArray(tree)) {
      tree.forEach((node) => attach(node, parent, nextRefs));
      return;
    }
    if (!tree || typeof tree !== "object") return;
    const ref = tree.props?.ref;
    // Keyed menu items retain DOM identity across renders, just like refs.
    const identity =
      ref ?? (tree.props?.role === "menuitem" ? text(tree) : null);
    let element = identity && refElements.get(identity);
    if (!element) {
      element = {
        style: {},
        isConnected: true,
        popoverOpen: false,
        querySelectorAll(selector) {
          assert.equal(selector, '[role="menuitem"]');
          return nodes(tree, (node) => node.props?.role === "menuitem").map(
            (node) => node.element,
          );
        },
        showPopover() {
          this.popoverOpen = true;
          this.showCount = (this.showCount ?? 0) + 1;
        },
        hidePopover() {
          this.popoverOpen = false;
        },
        matches(selector) {
          assert.equal(selector, ":popover-open");
          return this.popoverOpen;
        },
        getBoundingClientRect() {
          return this.role === "menu"
            ? {
                width: Math.min(200, parseFloat(this.style.maxWidth) || 200),
                height: 50,
              }
            : (geometry.anchor ?? {
                left: 260,
                right: 304,
                top: 337,
                bottom: 381,
              });
        },
        focus(options) {
          fakeDocument.activeElement = this;
          focused.push({ element: this, options });
        },
        contains(target) {
          for (let current = target; current; current = current.parent)
            if (current === this) return true;
          return false;
        },
      };
      if (identity) refElements.set(identity, element);
    }
    tree.element = element;
    element.parent = parent;
    element.role = tree.props?.role;
    if (ref) {
      ref.current = element;
      nextRefs.add(ref);
    }
    attach(tree.props?.children, element, nextRefs);
  }
  function render(nextProps = {}) {
    Object.assign(currentProps, nextProps);
    let renders = 0;
    do {
      assert(++renders < 20, "Card effects failed to settle");
      cursor = 0;
      dirty = false;
      tree = exports.TranslationCard(currentProps);
      const nextRefs = new Set();
      attach(tree, null, nextRefs);
      for (const ref of refs) if (!nextRefs.has(ref)) ref.current = null;
      refs = nextRefs;
      const pending = effects;
      effects = [];
      pending.forEach((effect) => effect());
    } while (dirty);
    return tree;
  }
  t.after(() => {
    hooks.forEach((hook) => hook?.cleanup?.());
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    requests,
    responses,
    memory,
    focused,
    document: fakeDocument,
    window: fakeWindow,
    render,
    button(label) {
      const button = nodes(
        render(),
        (node) =>
          node.type === "button" &&
          (node.props["aria-label"] === label || text(node) === label),
      )[0];
      assert(button, `Missing ${label}`);
      return button;
    },
    menu() {
      return nodes(render(), (node) => node.props?.role === "menu")[0];
    },
    actionArea() {
      return nodes(
        render(),
        (node) => node.type === "div" && node.props?.onKeyDown,
      )[0];
    },
    flushFrames() {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((callback) => callback());
      return render();
    },
    async click(label) {
      const button = this.button(label);
      assert(!button.props.disabled);
      button.props.onClick();
      await nextTick();
      render();
      this.flushFrames();
    },
    async settle() {
      await nextTick();
      render();
      this.flushFrames();
    },
  };
}

test("cards without the optional action preserve direct saving and saved-card editing", async (t) => {
  const card = setup(t);
  assert.equal(
    nodes(card.render(), (node) => node.props?.["aria-haspopup"] === "menu")
      .length,
    0,
  );
  await card.click("Save card to “German”");
  assert.equal(card.requests.length, 1);
  assert.equal(card.requests[0].url, "/api/word-sets/set-1/items");
  assert.equal(card.requests[0].options.method, "POST");
  assert.equal(card.requests[0].body.card.original, "Haus");
  assert.equal(card.requests[0].body.card.examplePairs[0].sample, "Ein Haus.");
  await card.click("Edit card in “German”");
  assert.equal(
    nodes(card.render(), (node) => node.type === "CardEditor").length,
    1,
  );
});

test("saving a card keeps literal readings and phrases separate from the study answer and example", async (t) => {
  const phrase = {
    sample: "das Eis brechen",
    translation: "разрядить обстановку",
  };
  const card = setup(t, {
    response: {
      original: phrase.sample,
      type: "verb",
      content_kind: "phrase",
      translation: phrase.translation,
      details: {
        literal_translation: "сломать лёд",
        verb_forms: ["brechen", "bricht", "brach", "hat gebrochen"],
        common_phrases: [phrase],
        idioms: [phrase],
        comments: "О начале разговора.",
      },
      example_usage: [
        {
          sample: "Der Witz brach das Eis.",
          translation: "Шутка разрядила обстановку.",
        },
      ],
    },
  });
  await card.click("Save card to “German”");
  const saved = card.requests[0].body.card;
  assert.equal(saved.translation, "разрядить обстановку");
  assert.equal(saved.examplePairs[0].sample, "Der Witz brach das Eis.");
  assert.equal(
    saved.examplePairs[0].translation,
    "Шутка разрядила обстановку.",
  );
  assert.equal(saved.studyExampleIndex, 0);
  assert.deepEqual(
    saved.wordDetails.forms.map((form) => form.value),
    ["brechen", "bricht", "brach", "hat gebrochen"],
  );
  assert.equal(saved.comments, "");
  assert.equal(saved.wordDetails.usage, "О начале разговора.");
  assert.equal(saved.wordDetails.literalTranslation, "сломать лёд");
  assert.deepEqual(saved.wordDetails.commonPhrases, [phrase]);
});

test("optional overflow action opens the translation exactly once without saving a card", async (t) => {
  let opens = 0;
  const card = setup(t, { actions: readerActions(() => opens++) });
  await card.click("More translation actions");
  assert.equal(
    card.button("More translation actions").props["aria-expanded"],
    true,
  );
  const item = card.button("Open in Translation");
  assert.equal(item.props.role, "menuitem");
  assert.equal(card.document.activeElement, item.element);
  assert.equal(card.menu().props.popover, "manual");
  assert.equal(card.menu().element.popoverOpen, true);
  assert.deepEqual(card.focused.at(-1).options, { preventScroll: true });
  await card.click("Open in Translation");
  assert.equal(opens, 1);
  assert.equal(card.menu(), undefined);
  assert.equal(card.requests.length, 0);
  assert.equal(
    card.document.activeElement,
    card.button("More translation actions").element,
  );
  assert.deepEqual(card.focused.at(-1).options, { preventScroll: true });
});

test("overflow keyboard opening, Escape and Tab preserve focus without dismissing an outer popup", async (t) => {
  const card = setup(t, { actions: readerActions() });
  const trigger = card.button("More translation actions");
  let prevented = false;
  trigger.props.onKeyDown({
    key: "ArrowDown",
    preventDefault() {
      prevented = true;
    },
  });
  card.render();
  card.flushFrames();
  assert.equal(prevented, true);
  assert.equal(
    card.document.activeElement,
    card.button("Open in Translation").element,
  );
  let stopped = false;
  card.actionArea().props.onKeyDown({
    key: "Escape",
    preventDefault() {
      prevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
  });
  card.render();
  card.flushFrames();
  assert.equal(stopped, true);
  assert.equal(card.menu(), undefined);
  assert.equal(card.document.activeElement, trigger.element);
  await card.click("More translation actions");
  let tabPrevented = false;
  card.actionArea().props.onKeyDown({
    key: "Tab",
    preventDefault() {
      tabPrevented = true;
    },
  });
  card.render();
  assert.equal(
    tabPrevented,
    false,
    "Native Tab must continue to the next control",
  );
  assert.equal(card.menu(), undefined);
  assert.equal(card.document.activeElement, trigger.element);
});

test("keyboard users can reach either chat action and return to the card without saving", async (t) => {
  const selected = [];
  const card = setup(t, {
    actions: ["Ask AI", "Etymology"].map((label) => ({
      label,
      onSelect: () => selected.push(label),
    })),
  });
  const trigger = card.button("More translation actions");
  const press = (key) =>
    card.actionArea().props.onKeyDown({ key, preventDefault() {} });
  trigger.props.onKeyDown({ key: "ArrowUp", preventDefault() {} });
  card.render();
  assert.equal(card.document.activeElement, card.button("Etymology").element);
  press("ArrowDown");
  assert.equal(card.document.activeElement, card.button("Ask AI").element);
  press("End");
  assert.equal(card.document.activeElement, card.button("Etymology").element);
  await card.click("Etymology");
  assert.equal(card.document.activeElement, trigger.element);
  assert.deepEqual(selected, ["Etymology"]);
  assert.equal(card.requests.length, 0);
});

test("outside pointer dismissal leaves outside focus alone while inside clicks keep the menu open", async (t) => {
  const card = setup(t, { actions: readerActions() });
  await card.click("More translation actions");
  card.document.dispatch("pointerdown", {
    target: card.button("Open in Translation").element,
  });
  assert(card.menu());
  const outside = {};
  card.document.activeElement = outside;
  card.document.dispatch("pointerdown", { target: outside });
  card.render();
  card.flushFrames();
  assert.equal(card.menu(), undefined);
  assert.equal(card.document.activeElement, outside);
});

test("floating dropdown flips above a low trigger and stays inside a narrow viewport", async (t) => {
  const card = setup(t, { actions: readerActions() }, {}, { innerHeight: 400 });
  await card.click("More translation actions");
  const menu = card.menu().element;
  assert.equal(
    menu.showCount,
    1,
    "The dropdown must enter the native top layer",
  );
  assert(card.actionArea().element.contains(menu));
  const left = parseFloat(menu.style.left);
  const top = parseFloat(menu.style.top);
  const { width, height } = menu.getBoundingClientRect();
  assert(top + height < 337, "A menu near the viewport bottom must flip above");
  assert(top >= 0 && top + height <= 400);
  assert(left >= 0 && left + width <= 320);
  assert.deepEqual(card.focused.at(-1).options, { preventScroll: true });
});

test("ancestor scrolling closes the dropdown and restores focus without moving the page", async (t) => {
  const card = setup(t, { actions: readerActions() });
  await card.click("More translation actions");
  const menu = card.menu().element;
  card.window.dispatch("scroll", {
    target: card.button("Open in Translation").element,
  });
  assert(card.menu(), "Scrolling inside the menu must keep it open");
  card.window.dispatch("scroll", { target: card.actionArea().element });
  card.render();
  card.flushFrames();
  assert.equal(card.menu(), undefined);
  assert.equal(menu.popoverOpen, false);
  assert.equal(
    card.document.activeElement,
    card.button("More translation actions").element,
  );
  assert.deepEqual(card.focused.at(-1).options, { preventScroll: true });

  await card.click("More translation actions");
  card.window.dispatch("resize", {});
  card.render();
  assert.equal(card.menu(), undefined);
});

test("set picker and overflow are mutually exclusive and the selected destination still saves correctly", async (t) => {
  const card = setup(t, { actions: readerActions() });
  await card.click("More translation actions");
  await card.click("Choose Anki set. Current set: German");
  assert.equal(card.menu(), undefined);
  assert.equal(
    nodes(card.render(), (node) => node.props?.role === "dialog").length,
    1,
  );
  await card.click("More translation actions");
  assert.equal(
    nodes(card.render(), (node) => node.props?.role === "dialog").length,
    0,
  );
  await card.click("Choose Anki set. Current set: German");
  await card.click("Travel");
  await card.click("Save card to “Travel”");
  assert.equal(card.requests[0].url, "/api/word-sets/set-2/items");
});

test("opening Translation remains available while the independent Save destinations load", async (t) => {
  let opens = 0;
  const card = setup(
    t,
    { actions: readerActions(() => opens++) },
    { isPending: true },
  );
  assert.equal(card.button("Loading sets…").props.disabled, true);
  await card.click("More translation actions");
  await card.click("Open in Translation");
  assert.equal(opens, 1);
  assert.equal(card.requests.length, 0);
});

test("lazy prepared cards still save once and later editor changes PATCH the same saved item", async (t) => {
  let prepared = 0;
  const draft = {
    original: "vorbereitet",
    translation: "готовый",
    wordDetails: { forms: [] },
    contentKind: "word",
    studyExampleIndex: null,
    comments: "",
    tags: "verb",
    examplePairs: [],
  };
  const card = setup(t, {
    actions: readerActions(),
    prepareCard: async () => {
      prepared++;
      return draft;
    },
  });
  await card.click("More translation actions");
  assert.equal(prepared, 0);
  await card.click("Save card to “German”");
  assert.equal(prepared, 1);
  assert.equal(card.requests[0].body.card.original, draft.original);
  assert.equal(card.menu(), undefined);
  await card.click("Edit card in “German”");
  const editor = nodes(card.render(), (node) => node.type === "CardEditor")[0];
  editor.props.onChange({ ...draft, translation: "обновлённый" });
  card.render();
  await card.click("Save changes");
  assert.equal(prepared, 1);
  assert.equal(card.requests[1].options.method, "PATCH");
  assert.equal(card.requests[1].body.contentRevision, 4);
  assert.equal(card.requests[1].body.itemId, "item-1");
  assert.equal(card.requests[1].body.translation, "обновлённый");
});

test("changing only the study selection sends the saved revision and keeps every example", async (t) => {
  const card = setup(
    t,
    { response: finnishTranslation, sourceLang: "fi" },
    {
      data: [
        { id: "set-1", name: "Finnish", sourceLang: "fi", targetLang: "ru" },
      ],
    },
  );
  await card.click("Save card to “Finnish”");
  assert.deepEqual(
    card.requests[0].body.card.examplePairs,
    finnishTranslation.example_usage,
  );
  await card.click("Edit card in “Finnish”");
  const editor = nodes(card.render(), (node) => node.type === "CardEditor")[0];
  const saved = editor.props.value;
  assert.equal(saved.studyExampleIndex, 0);
  assert.equal(card.button("Save changes").props.disabled, true);
  editor.props.onChange({ ...saved, studyExampleIndex: null });
  card.render();
  assert.equal(card.button("Save changes").props.disabled, false);
  await card.click("Save changes");
  const { body } = card.requests[1];
  assert.equal(body.contentRevision, 4);
  assert.equal(body.studyExampleIndex, null);
  assert.deepEqual(body.examplePairs, saved.examplePairs);
});

test("a conflict preserves the draft until a successful explicit reload and subsequent edits use the new revision", async (t) => {
  const card = setup(t);
  await card.click("Save card to “German”");
  await card.click("Edit card in “German”");
  const editor = () =>
    nodes(card.render(), (node) => node.type === "CardEditor")[0].props;
  const draft = { ...editor().value, comments: "my unfinished change" };
  editor().onChange(draft);
  const latest = {
    ...draft,
    comments: "other edit",
    studyExampleIndex: null,
    id: "item-1",
    contentRevision: 6,
    allowIncomplete: false,
  };
  card.responses.push(
    Response.json({ errorCode: "errors.cardEditConflict" }, { status: 409 }),
    Response.json({}, { status: 503 }),
    Response.json({ item: latest }),
  );
  await card.click("Save changes");
  assert.deepEqual(editor().value, draft);
  assert.equal(card.requests.length, 2);
  await card.click("Discard edits and reload");
  assert.deepEqual(editor().value, draft);
  await card.click("Discard edits and reload");
  assert.equal(card.requests[3].url, "/api/word-sets/set-1/items/item-1");
  assert.deepEqual(editor().value, note.noteContent(latest));
  assert.equal(card.button("Save changes").props.disabled, true);
  editor().onChange({ ...editor().value, studyExampleIndex: 0 });
  await card.click("Save changes");
  assert.equal(card.requests[4].body.contentRevision, 6);
  assert.equal(card.requests[4].body.comments, "other edit");
});

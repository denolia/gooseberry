import assert from "node:assert/strict";
import test from "node:test";
import { prepareConversion } from "../migrations/0018_study_card_content/convert.mjs";

const response = {
  original: "olla",
  translation: "to be",
  type: "verb",
  details: {
    verb_forms: {
      infinitive: "olla",
      third_person: "on",
      preterite: "oli",
      perfect: "on ollut",
    },
    comments: "Usage guidance",
    idioms: [{ sample: "olla oikeassa", sample_translation: "to be right" }],
  },
  example_usage: [
    {
      sample: "Minä olen kotona.",
      language_variant: "standard",
      sample_translation: "I'm home.",
    },
    {
      sample: "Mä oon kotona.",
      language_variant: "colloquial",
      sample_translation: "I'm home.",
    },
    { sample: "On kylmä.", sample_translation: "It's cold." },
  ],
};
const history = {
  id: "history",
  user_id: "owner",
  source_lang: "Finnish",
  target_lang: "English",
  response_json: response,
};
const fields = {
  original: "olla",
  translation: "to be",
  tags: "verb",
  wordForms: "olla * on * oli * on ollut",
  sample: "Minä olen kotona.; Mä oon kotona.; On kylmä.",
  sampleTranslation: "I'm home.; I'm home.; It's cold.",
  comments: "Usage guidance | olla oikeassa — to be right",
  examplePairs: [],
};
const item = {
  ...fields,
  id: "item",
  user_id: "owner",
  source_lang: "fi",
  target_lang: "en",
};

test("history recovers labeled and unlabeled Finnish examples and list verb forms", () => {
  const labeled = {
    ...item,
    id: "bulk",
    source_translation_id: history.id,
    sample:
      "Standard: Minä olen kotona.; Common colloquial: Mä oon kotona.; On kylmä.",
  };
  const { histories, notes, report } = prepareConversion({
    history: [history],
    items: [item, labeled],
    pending: [],
  });
  assert.deepEqual(report.invalid, []);
  assert.deepEqual(report.ambiguousExamples, []);
  assert.deepEqual(notes[0].value, notes[1].value);
  const saved = notes[0].value;
  assert.deepEqual(saved.examplePairs, [
    {
      sample: "Minä olen kotona.",
      colloquial: "Mä oon kotona.",
      translation: "I'm home.",
    },
    { sample: "On kylmä.", translation: "It's cold." },
  ]);
  assert.equal(saved.studyExampleIndex, 0);
  assert.equal(saved.comments, "");
  assert.equal(saved.wordDetails.usage, "Usage guidance");
  assert.deepEqual(saved.wordDetails.idioms, [
    { sample: "olla oikeassa", translation: "to be right" },
  ]);
  assert.deepEqual(histories[0].value.example_usage, saved.examplePairs);
  assert.deepEqual(histories[0].value.details.verb_forms, [
    "olla",
    "on",
    "oli",
    "on ollut",
  ]);
});

test("unrelated histories, nonunique matches and unknown examples stay unselected and verbatim", () => {
  const foreign = { ...history, user_id: "other" };
  for (const [entries, saved] of [
    [[foreign], item],
    [[history, { ...history, id: "duplicate" }], item],
    [
      [foreign, { ...history, id: "other" }],
      { ...item, source_translation_id: history.id },
    ],
    [
      [{ ...history, target_lang: "ru" }],
      { ...item, source_translation_id: history.id },
    ],
  ]) {
    const { notes, report } = prepareConversion({
      history: entries,
      items: [saved],
      pending: [],
    });
    const note = notes[0].value;
    assert.equal(note.comments, item.comments);
    assert.deepEqual(note.wordDetails.forms, [{ value: item.wordForms }]);
    assert.deepEqual(note.examplePairs, [
      { sample: item.sample, translation: item.sampleTranslation },
    ]);
    assert.equal(note.studyExampleIndex, null);
    assert.deepEqual(report.ambiguousExamples, [item.id]);
    assert.deepEqual(report.uncertainKinds, [item.id]);
  }
});

test("explicit pairs retain selection, punctuation and unmatched translations", () => {
  const examplePairs = [
    { sample: "First", translation: "One" },
    { sample: "Second; actually one sentence.", translation: "Two" },
    { sample: "", translation: "Three" },
  ];
  const edited = {
    ...item,
    examplePairs,
    sample: examplePairs[1].sample,
    sampleTranslation: "Two",
    comments: "My notes",
    wordForms: "My forms",
    source_translation_id: history.id,
  };
  const { notes } = prepareConversion({
    history: [history],
    items: [edited],
    pending: [],
  });
  const note = notes[0].value;
  assert.deepEqual(note.examplePairs, examplePairs);
  assert.equal(note.studyExampleIndex, 1);
  assert.equal(note.comments, edited.comments);
  assert.deepEqual(note.wordDetails.forms, [{ value: edited.wordForms }]);
});

test("a Finnish label alone does not join examples with different translations", () => {
  const example_usage = response.example_usage.map((e, i) =>
    i === 1 ? { ...e, sample_translation: "Another translation" } : e,
  );
  const { histories } = prepareConversion({
    history: [{ ...history, response_json: { ...response, example_usage } }],
    items: [],
    pending: [],
  });
  assert.deepEqual(
    histories[0].value.example_usage,
    example_usage.map((e) => ({
      sample: e.sample,
      translation: e.sample_translation,
    })),
  );
});

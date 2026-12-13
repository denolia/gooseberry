import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CardFieldsSchema,
  draftFromFields,
  fieldsFromDraft,
  studyFieldsFromDraft,
} from "../src/app/utils/cardDraft.ts";
import {
  NewVocabularyNoteSchema,
  VocabularyNoteSchema,
} from "../src/lib/vocabulary/note.ts";

const vocabularyNote = {
  contentKind: "word",
  original: "olla",
  translation: "to be",
  tags: "verb",
  comments: "My note | unchanged",
  wordDetails: {
    forms: [{ value: "olen, olet" }],
    usage: "A usage note.",
  },
  examplePairs: [
    { sample: "Unpaired", translation: "", colloquial: "  " },
    {
      sample: "Minä olen kotona; entä sinä?",
      translation: "I'm home; how about you?",
      colloquial: "Mä oon kotona; entä sä?",
    },
  ],
  studyExampleIndex: 1,
};

test("a saved note keeps forms, usage, personal notes and example wording separate", () => {
  const saved = NewVocabularyNoteSchema.parse(vocabularyNote);
  assert.deepEqual(saved.wordDetails.forms, vocabularyNote.wordDetails.forms);
  assert.deepEqual(saved.wordDetails.idioms, []);
  assert.equal(saved.wordDetails.usage, vocabularyNote.wordDetails.usage);
  assert.equal(saved.comments, vocabularyNote.comments);
  assert.deepEqual(saved.examplePairs, [
    { sample: "Unpaired", translation: "" },
    vocabularyNote.examplePairs[1],
  ]);
  assert.deepEqual(
    VocabularyNoteSchema.parse(JSON.parse(JSON.stringify(saved))),
    saved,
  );
});

test("existing incomplete imports keep their text while new notes need both sides", () => {
  const incomplete = { ...vocabularyNote, original: "  " };
  assert.equal(VocabularyNoteSchema.parse(incomplete).original, "  ");
  assert.equal(NewVocabularyNoteSchema.safeParse(incomplete).success, false);
});

test("only complete examples of words and phrases may be selected", () => {
  for (const studyExampleIndex of [undefined, -1, 0, 0.5, 2]) {
    const result = NewVocabularyNoteSchema.safeParse({
      ...vocabularyNote,
      studyExampleIndex,
    });
    assert.equal(result.success, false);
    assert.deepEqual(result.error.issues[0].path, ["studyExampleIndex"]);
  }
  const sentence = { ...vocabularyNote, contentKind: "sentence" };
  assert.equal(VocabularyNoteSchema.safeParse(sentence).success, false);
  assert.equal(
    VocabularyNoteSchema.parse({ ...sentence, studyExampleIndex: null })
      .studyExampleIndex,
    null,
  );
});

const fields = {
  original: "entdecken",
  translation: "discover",
  wordForms: "",
  sample: "First example; Second example",
  sampleTranslation: "First translation; Second translation",
  comments: "",
  tags: "verb",
};

test("removing an example removes the matching translation from exported fields", () => {
  const draft = draftFromFields(fields);
  draft.examples.splice(0, 1);
  const result = fieldsFromDraft(draft);
  assert.equal(result.sample, "Second example");
  assert.equal(result.sampleTranslation, "Second translation");
});

test("structured imported examples preserve semicolons and unmatched pairs", () => {
  const pairs = [{ sample: "A sentence; with punctuation.", translation: "Один пример; с пунктуацией." },
    { sample: "Unpaired source", translation: "" }];
  const draft = draftFromFields({ ...fields, examplePairs: pairs });
  assert.deepEqual(draft.examples, pairs);
  const saved = studyFieldsFromDraft(draft);
  assert.equal(saved.sample, pairs[0].sample);
  assert.equal(saved.sampleTranslation, pairs[0].translation);
  assert.deepEqual(saved.examplePairs, pairs);
  assert.equal(draft.examples.length, 2);
});
test("preserves unmatched legacy example translations when opening the editor", () => {
  const result = draftFromFields({ ...fields, sample: "First example" });
  assert.equal(result.examples.length, 2);
  assert.equal(result.examples[1].sample, "");
  assert.equal(result.examples[1].translation, "Second translation");
});
test("allows cards without examples and rejects blank required fields", () => {
  const draft = draftFromFields(fields);
  draft.examples = [];
  assert.equal(CardFieldsSchema.parse(fieldsFromDraft(draft)).sample, "");
  assert.equal(
    CardFieldsSchema.safeParse({ ...fields, translation: "  " }).success,
    false,
  );
});

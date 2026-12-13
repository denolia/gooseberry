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
  defaultStudyExampleIndex,
  editExamples,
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

test("stored selections must refer to complete pairs regardless of note kind", () => {
  for (const studyExampleIndex of [undefined, -1, 0, 0.5, 2]) {
    const result = NewVocabularyNoteSchema.safeParse({
      ...vocabularyNote,
      studyExampleIndex,
    });
    assert.equal(result.success, false);
    assert.deepEqual(result.error.issues[0].path, ["studyExampleIndex"]);
  }
  const sentence = { ...vocabularyNote, contentKind: "sentence" };
  assert.equal(VocabularyNoteSchema.parse(sentence).studyExampleIndex, 1);
  assert.equal(
    VocabularyNoteSchema.parse({ ...sentence, studyExampleIndex: null })
      .studyExampleIndex,
    null,
  );
});

const another = { sample: "Olen täällä.", translation: "I'm here." };

test("new words and phrases default to the first complete example, sentences never do", () => {
  const examples = [...vocabularyNote.examplePairs, another];
  for (const kind of ["word", "phrase"]) {
    assert.equal(defaultStudyExampleIndex(kind, examples), 1);
    assert.equal(defaultStudyExampleIndex(kind, []), null);
    assert.equal(
      defaultStudyExampleIndex(kind, [{ sample: "  ", translation: "Here" }]),
      null,
    );
  }
  assert.equal(defaultStudyExampleIndex("sentence", examples), null);
});

test("No example survives adding and completing examples and reopening the note", () => {
  for (const contentKind of ["word", "phrase", "sentence"]) {
    const note = VocabularyNoteSchema.parse({
      ...vocabularyNote,
      contentKind,
      studyExampleIndex: null,
    });
    const added = editExamples(note, { type: "add", example: another });
    const updated = editExamples(added, {
      type: "update",
      index: 0,
      changes: { translation: "Complete now" },
    });
    assert.equal(updated.examplePairs.length, 3);
    assert.equal(VocabularyNoteSchema.parse(updated).studyExampleIndex, null);
  }
});

test("selection follows the same row through moves, deletion and editing duplicate examples", () => {
  const note = VocabularyNoteSchema.parse({
    ...vocabularyNote,
    examplePairs: [another, another, ...vocabularyNote.examplePairs],
  });
  const moved = editExamples(note, { type: "move", index: 3, to: 0 });
  assert.equal(moved.studyExampleIndex, 2);
  const removed = editExamples(moved, { type: "remove", index: 0 });
  assert.equal(removed.studyExampleIndex, 1);
  const updated = editExamples(removed, {
    type: "update",
    index: 1,
    changes: { sample: "Olen tässä." },
  });
  assert.equal(updated.studyExampleIndex, 1);
  assert.equal(updated.examplePairs[1].sample, "Olen tässä.");
  assert.equal(note.examplePairs[1].sample, another.sample);
});

test("losing the chosen pair falls back to the first complete pair, then to none", () => {
  const note = editExamples(VocabularyNoteSchema.parse(vocabularyNote), {
    type: "add",
    example: another,
  });
  const partial = editExamples(note, {
    type: "update",
    index: 1,
    changes: { translation: "\t " },
  });
  assert.equal(partial.studyExampleIndex, 2);
  assert.equal(partial.examplePairs[1].sample, note.examplePairs[1].sample);
  const removed = editExamples(
    { ...note, studyExampleIndex: 2 },
    { type: "remove", index: 2 },
  );
  assert.equal(removed.studyExampleIndex, 1);
  const last = editExamples(removed, { type: "remove", index: 1 });
  assert.equal(last.studyExampleIndex, null);
  assert.deepEqual(last.examplePairs, [note.examplePairs[0]]);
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

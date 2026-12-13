import { z } from "zod";
import {
  defaultStudyExampleIndex,
  ExamplePairsSchema,
  isCompleteExample,
  VocabularyNoteSchema,
} from "../../src/lib/vocabulary/note.ts";
import { convertHistory, languageCode } from "./history.mjs";

const stagedNote = z.looseObject({
  wordForms: z.string(),
  sample: z.string(),
  sampleTranslation: z.string(),
  examplePairs: ExamplePairsSchema,
});

function scope(row) {
  return [
    row.user_id,
    languageCode(row.source_lang),
    languageCode(row.target_lang),
  ];
}

function signature(row, fields, sample) {
  return JSON.stringify([
    ...scope(row),
    fields.original,
    fields.translation,
    fields.tags,
    fields.wordForms,
    fields.comments,
    sample,
    fields.sampleTranslation,
  ]);
}

function examplesFor(note, history) {
  const pairs = ExamplePairsSchema.parse(note.examplePairs);
  const { sample, sampleTranslation: translation } = note;
  const selected = pairs.findIndex(
    (pair) =>
      pair.sample === sample &&
      pair.translation === translation &&
      isCompleteExample(pair),
  );
  if (selected !== -1) return { pairs, selected };
  if (!sample && !translation) return { pairs };
  if (pairs.length) {
    // Both representations were sometimes written for the same examples.
    if (
      pairs.some((e) => e.sample === sample && e.translation === translation) ||
      (pairs.map((e) => e.sample).join("; ") === sample &&
        pairs.map((e) => e.translation).join("; ") === translation)
    ) {
      return { pairs };
    }
  }
  if (
    history?.fields.samples.has(sample) &&
    history.fields.sampleTranslation === translation
  ) {
    if (!pairs.length) return { pairs: history.response.example_usage };
    // An edited explicit list takes precedence over a stale generated copy.
    return { pairs };
  }
  const ambiguous = /[;\r\n]/.test(sample) || /[;\r\n]/.test(translation);
  return { pairs: [...pairs, { sample, translation }], ambiguous };
}

function convertNote(note, history, warnings) {
  const contentKind = history?.response.content_kind ?? "word";
  if (!history || history.uncertain) warnings.uncertainKinds.push(note.id);
  const generated = history && note.comments === history.fields.comments;
  const forms =
    history && note.wordForms === history.fields.wordForms
      ? history.wordDetails.forms
      : note.wordForms.trim()
        ? [{ value: note.wordForms }]
        : [];
  const { pairs, selected, ambiguous } = examplesFor(note, history);
  if (ambiguous) warnings.ambiguousExamples.push(note.id);
  const candidates = ambiguous ? pairs.slice(0, -1) : pairs;
  return VocabularyNoteSchema.parse({
    contentKind,
    original: note.original,
    translation: note.translation,
    tags: note.tags,
    comments: generated ? "" : note.comments,
    wordDetails: { ...(generated ? history.wordDetails : {}), forms },
    examplePairs: pairs,
    studyExampleIndex:
      contentKind === "sentence"
        ? null
        : (selected ?? defaultStudyExampleIndex(contentKind, candidates)),
  });
}

// Build both lookup tables before changing any history. A duplicate signature
// is unusable, even if the responses appear to be identical.
export function prepareConversion({ history, items, pending }) {
  const report = {
    counts: {
      history: history.length,
      items: items.length,
      pending: pending.length,
    },
    uncertainKinds: [],
    ambiguousExamples: [],
    invalid: [],
  };
  const byId = new Map();
  const byFields = new Map();
  function convert(table, rows, transform) {
    const updates = [];
    for (const row of rows) {
      try {
        updates.push({ id: row.id, value: transform(row) });
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error;
        // Report locations without printing private text.
        report.invalid.push({
          table,
          id: row.id,
          issues: error.issues.map(({ path, code }) => ({ path, code })),
        });
      }
    }
    return updates;
  }
  const histories = convert("translation_history", history, (row) => {
    const result = convertHistory(row);
    byId.set(JSON.stringify([...scope(row), row.id]), result);
    for (const sample of result.fields.samples) {
      const key = signature(row, result.fields, sample);
      byFields.set(key, byFields.has(key) ? null : result);
    }
    return result.response;
  });
  const notes = convert("word_set_item", items, (row) => {
    const match = row.source_translation_id
      ? byId.get(JSON.stringify([...scope(row), row.source_translation_id]))
      : !row.source_note_key && byFields.get(signature(row, row, row.sample));
    return convertNote(row, match || undefined, report);
  });
  const imports = convert("import_source_note", pending, (row) => {
    const mapped = stagedNote.parse(row.mapped_content);
    const note = convertNote({ ...mapped, id: row.id }, undefined, report);
    delete mapped.wordForms;
    delete mapped.sample;
    delete mapped.sampleTranslation;
    return { ...mapped, ...note };
  });
  return { report, histories, notes, imports };
}

import { z } from "zod";

export const ContentKindSchema = z.enum(["word", "phrase", "sentence"]);
export type ContentKind = z.infer<typeof ContentKindSchema>;

const text = z.string().max(50000);

export const ExampleSchema = z
  .strictObject({
    sample: text,
    translation: text,
    colloquial: text.optional(),
  })
  .transform(({ sample, translation, colloquial }) =>
    colloquial?.trim()
      ? { sample, translation, colloquial }
      : { sample, translation },
  );
export type Example = z.infer<typeof ExampleSchema>;
export const ExamplePairsSchema = z.array(ExampleSchema).max(20);

export function isCompleteExample(example: Example) {
  return !!(example.sample.trim() && example.translation.trim());
}

const FormSchema = z.strictObject({
  label: z
    .enum(["article", "plural", "genitive", "standard", "colloquial"])
    .optional(),
  value: z
    .string()
    .max(20000)
    .refine((value) => !!value.trim()),
});

export const WordDetailsSchema = z.strictObject({
  forms: z.array(FormSchema).default([]),
  literalTranslation: text.optional(),
  alternativeTranslations: z.array(text).default([]),
  usage: text.optional(),
  usageFrequency: z.enum(["✅", "⚠️", "❌"]).optional(),
  stylisticKind: z
    .enum([
      "formal",
      "informal",
      "neutral",
      "rude",
      "poetic",
      "technical",
      "archaic",
    ])
    .optional(),
  languageVariant: z
    .enum(["standard", "colloquial", "register-neutral"])
    .optional(),
  grammaticalAnalysis: text.optional(),
  verbPrepositionCase: z.array(ExampleSchema).default([]),
  verbNoun: z.array(ExampleSchema).default([]),
  commonPhrases: z.array(ExampleSchema).default([]),
  idioms: z.array(ExampleSchema).default([]),
});
export type WordDetails = z.infer<typeof WordDetailsSchema>;

// Imported notes may still need a source or translation. Keep their text
// intact when editing other fields or migrating them.
const headword = z.string().max(10000);
export const VocabularyNoteSchema = z
  .strictObject({
    contentKind: ContentKindSchema,
    original: headword,
    translation: headword,
    tags: z.string().max(2000),
    comments: text,
    wordDetails: WordDetailsSchema,
    examplePairs: ExamplePairsSchema,
    studyExampleIndex: z.int().nonnegative().nullable(),
  })
  .refine(
    ({ examplePairs, studyExampleIndex: index }) =>
      index === null ||
      (index < examplePairs.length &&
        index >= 0 &&
        isCompleteExample(examplePairs[index])),
    { path: ["studyExampleIndex"], message: "Select a complete example." },
  );
export type VocabularyNote = z.infer<typeof VocabularyNoteSchema>;

// Read just the editable content from a row that also has ownership,
// scheduling or import metadata.
export function noteContent({
  contentKind,
  original,
  translation,
  wordDetails,
  tags,
  comments,
  examplePairs,
  studyExampleIndex,
}: VocabularyNote): VocabularyNote {
  return {
    contentKind,
    original,
    translation,
    wordDetails,
    tags,
    comments,
    examplePairs,
    studyExampleIndex,
  };
}

export const NewVocabularyNoteSchema = VocabularyNoteSchema.safeExtend({
  original: headword.trim().min(1),
  translation: headword.trim().min(1),
});

// Apply this default on creation or when the chosen example is lost.
// A saved null is an explicit choice, even if complete examples exist.
export function defaultStudyExampleIndex(
  kind: ContentKind,
  examples: readonly Example[],
): number | null {
  if (kind === "sentence") return null;
  const index = examples.findIndex(isCompleteExample);
  return index < 0 ? null : index;
}

type ExampleEdit =
  | { type: "add"; example: Example }
  | { type: "update"; index: number; changes: Partial<Example> }
  | { type: "remove"; index: number }
  | { type: "move"; index: number; to: number };

export function editExamples(
  note: VocabularyNote,
  edit: ExampleEdit,
): VocabularyNote {
  // Carry selection with the row during the edit. Even identical sentences
  // can be moved independently, without storing IDs on examples.
  const rows = note.examplePairs.map((example, index) => ({
    example,
    selected: index === note.studyExampleIndex,
  }));
  switch (edit.type) {
    case "add":
      rows.push({ example: edit.example, selected: false });
      break;
    case "update":
      rows[edit.index].example = {
        ...rows[edit.index].example,
        ...edit.changes,
      };
      break;
    case "remove":
      rows.splice(edit.index, 1);
      break;
    case "move": {
      const [moved] = rows.splice(edit.index, 1);
      rows.splice(edit.to, 0, moved);
      break;
    }
  }
  const examplePairs = rows.map((row) => row.example);
  let studyExampleIndex = null;
  if (note.studyExampleIndex !== null) {
    const index = rows.findIndex(
      (row) => row.selected && isCompleteExample(row.example),
    );
    studyExampleIndex =
      index < 0
        ? defaultStudyExampleIndex(note.contentKind, examplePairs)
        : index;
  }
  return { ...note, examplePairs, studyExampleIndex };
}

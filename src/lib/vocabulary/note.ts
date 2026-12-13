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
    ({ contentKind, examplePairs, studyExampleIndex: index }) =>
      index === null ||
      (contentKind !== "sentence" &&
        index < examplePairs.length &&
        index >= 0 &&
        isCompleteExample(examplePairs[index])),
    { path: ["studyExampleIndex"], message: "Select a complete example." },
  );
export type VocabularyNote = z.infer<typeof VocabularyNoteSchema>;

export const NewVocabularyNoteSchema = VocabularyNoteSchema.safeExtend({
  original: headword.trim().min(1),
  translation: headword.trim().min(1),
});

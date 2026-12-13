import { z } from "zod";

const TargetLanguageTextSchema = z
  .string()
  .describe(
    "Write this text in the target language specified by the system prompt.",
  );

const LanguageVariantSchema = z.enum([
  "standard",
  "colloquial",
  "register-neutral",
]);

const BaseExampleUsageSchema = z.object({
  sample: z.string(),
  translation: TargetLanguageTextSchema,
});
const expressions = z.array(BaseExampleUsageSchema).nullable();

const BaseTranslationDetailsSchema = z.object({
  literal_translation: TargetLanguageTextSchema.nullable(),
  article: z.string().nullable(),
  plural: z.string().nullable(),
  genitive: z.string().nullable(),
  verb_forms: z.array(z.string()).nullable(),
  verb_preposition_case: expressions,
  verb_noun: expressions,
  alternative_translations: z.array(TargetLanguageTextSchema).nullable(),
  common_phrases: expressions,
  idioms: expressions,
  usage_frequency: z.enum(["✅", "⚠️", "❌"]).nullable(),

  stylistic_kind: z
    .enum([
      "formal",
      "informal",
      "neutral",
      "rude",
      "poetic",
      "technical",
      "archaic",
    ])
    .nullable(), // Stylistic classification
  sentence_grammatical_analysis: TargetLanguageTextSchema.nullable(),
  comments: TargetLanguageTextSchema.nullable(),
});

export const BaseTranslationResponseSchema = z.object({
  original: z.string(),
  content_kind: z.enum(["word", "phrase", "sentence"]),
  type: z.enum(["noun", "verb", "adjective", "adverb", "other"]).nullable(),
  translation: TargetLanguageTextSchema,
  details: BaseTranslationDetailsSchema,
  example_usage: z.array(BaseExampleUsageSchema).nullable(),
});

export const FinnishTranslationResponseSchema =
  BaseTranslationResponseSchema.extend({
    details: BaseTranslationDetailsSchema.extend({
      language_variant: LanguageVariantSchema.nullable(),
      standard_form: z.string().nullable(),
      colloquial_form: z.string().nullable(),
    }),
    example_usage: z
      .array(BaseExampleUsageSchema.extend({ colloquial: z.string() }))
      .nullable(),
  });

export const TranslationResponseSchema = BaseTranslationResponseSchema.extend({
  details: BaseTranslationDetailsSchema.extend({
    language_variant: LanguageVariantSchema.nullable().optional(),
    standard_form: z.string().nullable().optional(),
    colloquial_form: z.string().nullable().optional(),
  }),
  example_usage: z
    .array(BaseExampleUsageSchema.extend({ colloquial: z.string().optional() }))
    .nullable(),
});

export type TranslationResponse = z.infer<typeof TranslationResponseSchema>;

export function formatVerbForms(
  forms: TranslationResponse["details"]["verb_forms"],
) {
  return (forms ?? []).filter((form) => form && form !== "-").join(" * ");
}

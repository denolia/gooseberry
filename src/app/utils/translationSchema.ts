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

const BaseTranslationDetailsSchema = z.object({
  literal_translation: TargetLanguageTextSchema.nullable(),
  article: z.string().nullable(),

  plural: z.string().nullable(),
  genitive: z.string().nullable(),
  verb_forms: z.array(z.string()).nullable(),
  verb_preposition_case: z
    .array(
      z.object({
        sample: z.string(),
        sample_translation: TargetLanguageTextSchema,
      }),
    )
    .nullable(),
  verb_noun: z
    .array(
      z.object({
        sample: z.string(),
        sample_translation: TargetLanguageTextSchema,
      }),
    )
    .nullable(),
  alternative_translations: z.array(TargetLanguageTextSchema).nullable(),
  common_phrases: z
    .array(
      z.object({
        sample: z.string(),
        sample_translation: TargetLanguageTextSchema,
      }),
    )
    .nullable(),
  idioms: z
    .array(
      z.object({
        sample: z.string(),
        sample_translation: TargetLanguageTextSchema,
      }),
    )
    .nullable(),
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

const BaseExampleUsageSchema = z.object({
  sample: z.string(),
  sample_translation: TargetLanguageTextSchema,
});

export const BaseTranslationResponseSchema = z.object({
  original: z.string(), // The original source-language text
  type: z
    .enum(["noun", "verb", "adjective", "adverb", "sentence", "other"])
    .nullable(),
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
      .array(
        z.object({
          standard: z.string(),
          colloquial: z.string(),
          sample_translation: TargetLanguageTextSchema,
        }),
      )
      .nullable(),
  });

// Keep the two registers together during generation, then use the same
// labeled examples as the reader, saved cards and existing history.
export function parseFinnishTranslation(value: unknown): TranslationResponse {
  const { example_usage, ...response } =
    FinnishTranslationResponseSchema.parse(value);
  const variants = ["standard", "colloquial"] as const;
  return {
    ...response,
    example_usage:
      example_usage?.flatMap((example) =>
        variants.map((variant) => ({
          sample: example[variant],
          language_variant: variant,
          sample_translation: example.sample_translation,
        })),
      ) ?? null,
  };
}

// History can contain the fixed set of verb forms used before prompt v4.
const LegacyVerbFormsSchema = z.object({
  infinitive: z.string(),
  third_person: z.string(),
  preterite: z.string(),
  perfect: z.string(),
});

export const TranslationResponseSchema = BaseTranslationResponseSchema.extend({
  details: BaseTranslationDetailsSchema.extend({
    literal_translation:
      BaseTranslationDetailsSchema.shape.literal_translation.optional(),
    verb_forms: BaseTranslationDetailsSchema.shape.verb_forms.or(
      LegacyVerbFormsSchema,
    ),
    language_variant: LanguageVariantSchema.nullable().optional(),
    standard_form: z.string().nullable().optional(),
    colloquial_form: z.string().nullable().optional(),
  }),
  example_usage: z
    .array(
      BaseExampleUsageSchema.extend({
        language_variant: LanguageVariantSchema.nullable().optional(),
      }),
    )
    .nullable(),
});

// TypeScript type
export type TranslationResponse = z.infer<typeof TranslationResponseSchema>;

export function formatVerbForms(
  forms: TranslationResponse["details"]["verb_forms"],
) {
  if (!forms) return "";
  const values = Array.isArray(forms)
    ? forms
    : [forms.infinitive, forms.third_person, forms.preterite, forms.perfect];
  return values.filter((form) => form && form !== "-").join(" * ");
}

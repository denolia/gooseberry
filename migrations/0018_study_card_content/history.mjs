import { z } from "zod";
import { LanguageCodes } from "../../src/components/ui/Languages.ts";
import {
  ExamplePairsSchema,
  WordDetailsSchema,
} from "../../src/lib/vocabulary/note.ts";

export function languageCode(value) {
  return LanguageCodes[value] ?? value.toLowerCase();
}

const text = z.string().nullish();
const pair = z.strictObject({
  sample: z.string(),
  sample_translation: z.string(),
  language_variant: z
    .enum(["standard", "colloquial", "register-neutral"])
    .nullish(),
});
const expressions = z.array(pair).nullish();
const oldHistory = z.strictObject({
  original: z.string(),
  translation: z.string(),
  type: z
    .enum([
      "noun",
      "verb",
      "adjective",
      "adverb",
      "sentence",
      "phrase",
      "other",
    ])
    .nullable(),
  example_usage: expressions,
  details: z.strictObject({
    article: text,
    plural: text,
    genitive: text,
    verb_forms: z
      .union([
        z.array(z.string()),
        z
          .strictObject({
            infinitive: z.string(),
            third_person: z.string(),
            preterite: z.string(),
            perfect: z.string(),
          })
          .transform((v) => [
            v.infinitive,
            v.third_person,
            v.preterite,
            v.perfect,
          ]),
      ])
      .nullish(),
    literal_translation: text,
    alternative_translations: z.array(z.string()).nullish(),
    usage_frequency: text,
    stylistic_kind: text,
    language_variant: text,
    standard_form: text,
    colloquial_form: text,
    sentence_grammatical_analysis: text,
    comments: text,
    common_phrases: expressions,
    idioms: expressions,
    verb_preposition_case: expressions,
    verb_noun: expressions,
  }),
});

function convertPairs(entries, finnish) {
  const pairs = [];
  for (let i = 0; i < entries.length; i++) {
    const current = entries[i];
    const next = entries[i + 1];
    const example = {
      sample: current.sample,
      translation: current.sample_translation,
    };
    if (
      finnish &&
      current.language_variant === "standard" &&
      next?.language_variant === "colloquial" &&
      next.sample_translation === example.translation &&
      example.translation.trim() &&
      current.sample.trim() &&
      next.sample.trim()
    ) {
      example.colloquial = next.sample;
      i++;
    }
    pairs.push(example);
  }
  return pairs;
}

function formsFor({ original, type, details }, finnish) {
  const forms = [];
  if (type === "noun") {
    for (const label of ["article", "plural", "genitive"]) {
      const value = details[label];
      if (value?.trim() && value !== "-") forms.push({ label, value });
    }
  }
  if (type === "verb") {
    for (const value of details.verb_forms ?? []) {
      if (value.trim() && value !== "-") forms.push({ value });
    }
  }
  if (finnish) {
    for (const label of ["standard", "colloquial"]) {
      const value = details[`${label}_form`];
      if (value?.trim() && value !== original) forms.push({ label, value });
    }
  }
  return forms;
}

// Reproduce the old generated strings solely to establish exact matches.
// Library bulk saves added Finnish labels, direct saves omitted them.
function oldFields(
  { original, translation, type, details: d, example_usage },
  forms,
  finnish,
) {
  const examples = example_usage ?? [];
  const labels = {
    plural: "Pl: ",
    genitive: "Gen: ",
    standard: "Standard: ",
    colloquial: "Common colloquial: ",
  };
  const noun = [];
  const other = [];
  for (const { label, value } of forms) {
    const parts = ["article", "plural", "genitive"].includes(label)
      ? noun
      : other;
    parts.push((labels[label] ?? "") + value);
  }
  const comments = [];
  if (d.literal_translation)
    comments.push(`Literally “${d.literal_translation}”`);
  if (d.alternative_translations?.length)
    comments.push(`Alt: ${d.alternative_translations.join(", ")}`);
  if (d.usage_frequency) comments.push(`Freq: ${d.usage_frequency}`);
  if (d.stylistic_kind) comments.push(`Style: ${d.stylistic_kind}`);
  if (finnish && d.language_variant)
    comments.push(`Finnish register: ${d.language_variant.replace("-", " ")}`);
  if (d.sentence_grammatical_analysis)
    comments.push(d.sentence_grammatical_analysis);
  if (d.comments) comments.push(d.comments);
  const phrase = (e) => `${e.sample} — ${e.sample_translation}`;
  const seen = new Set(examples.map(phrase));
  for (const list of [
    d.common_phrases,
    d.idioms,
    d.verb_preposition_case,
    d.verb_noun,
  ]) {
    for (const entry of list ?? []) {
      if (
        !entry.sample.trim() ||
        !entry.sample_translation.trim() ||
        seen.has(phrase(entry))
      )
        continue;
      comments.push(phrase(entry));
      seen.add(phrase(entry));
    }
  }
  const sample = examples.map((e) => e.sample).join("; ");
  const labeled = examples
    .map((e) => (labels[e.language_variant] ?? "") + e.sample)
    .join("; ");
  return {
    original:
      type === "noun" && d.article ? `${d.article} ${original}` : original,
    translation,
    wordForms: [noun.join(", "), ...other].filter(Boolean).join(" * "),
    samples: new Set(finnish ? [sample, labeled] : [sample]),
    sampleTranslation: examples.map((e) => e.sample_translation).join("; "),
    comments: comments.join(" | "),
    tags: type || "other",
  };
}

export function convertHistory(row) {
  const raw = oldHistory.parse(row.response_json);
  const finnish = languageCode(row.source_lang) === "fi";
  const d = raw.details;
  const forms = formsFor(raw, finnish);
  const contentKind = ["sentence", "phrase"].includes(raw.type)
    ? raw.type
    : "word";
  const details = {
    article: null,
    plural: null,
    genitive: null,
    literal_translation: null,
    alternative_translations: null,
    usage_frequency: null,
    stylistic_kind: null,
    sentence_grammatical_analysis: null,
    comments: null,
    ...d,
    verb_forms: d.verb_forms ?? null,
    common_phrases: convertPairs(d.common_phrases ?? [], finnish),
    idioms: convertPairs(d.idioms ?? [], finnish),
    verb_preposition_case: convertPairs(d.verb_preposition_case ?? [], finnish),
    verb_noun: convertPairs(d.verb_noun ?? [], finnish),
  };
  const wordDetails = WordDetailsSchema.parse({
    forms,
    literalTranslation: d.literal_translation ?? undefined,
    alternativeTranslations: d.alternative_translations ?? [],
    usage: d.comments ?? undefined,
    usageFrequency: d.usage_frequency ?? undefined,
    stylisticKind: d.stylistic_kind ?? undefined,
    languageVariant: d.language_variant ?? undefined,
    grammaticalAnalysis: d.sentence_grammatical_analysis ?? undefined,
    commonPhrases: details.common_phrases,
    idioms: details.idioms,
    verbPrepositionCase: details.verb_preposition_case,
    verbNoun: details.verb_noun,
  });
  return {
    fields: oldFields(raw, forms, finnish),
    uncertain: !raw.type || raw.type === "other",
    wordDetails,
    response: {
      ...raw,
      content_kind: contentKind,
      type: contentKind === "word" ? raw.type : null,
      details,
      example_usage: ExamplePairsSchema.parse(
        convertPairs(raw.example_usage ?? [], finnish),
      ),
    },
  };
}

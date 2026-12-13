import type { TranslationResponse } from "@/app/utils/translationSchema";
import {
  defaultStudyExampleIndex,
  VocabularyNoteSchema,
  type VocabularyNote,
  type WordDetails,
} from "@/lib/vocabulary/note";

export function noteFromTranslation(response: TranslationResponse) {
  const {
    content_kind: contentKind,
    original,
    translation,
    type,
    details: d,
  } = response;
  const forms: WordDetails["forms"] = [];
  if (type === "noun") {
    for (const label of ["article", "plural", "genitive"] as const) {
      const value = d[label];
      if (value?.trim() && value !== "-") forms.push({ label, value });
    }
  }
  if (type === "verb") {
    for (const value of d.verb_forms ?? []) {
      if (value.trim() && value !== "-") forms.push({ value });
    }
  }
  for (const label of ["standard", "colloquial"] as const) {
    const value = d[`${label}_form`];
    if (value?.trim() && value !== original) forms.push({ label, value });
  }
  const examplePairs = response.example_usage ?? [];
  return VocabularyNoteSchema.parse({
    contentKind,
    original:
      type === "noun" && d.article ? `${d.article} ${original}` : original,
    translation,
    tags: type ?? "other",
    comments: "",
    wordDetails: {
      forms,
      literalTranslation: d.literal_translation ?? undefined,
      alternativeTranslations: d.alternative_translations ?? [],
      usage: d.comments ?? undefined,
      usageFrequency: d.usage_frequency ?? undefined,
      stylisticKind: d.stylistic_kind ?? undefined,
      languageVariant: d.language_variant ?? undefined,
      grammaticalAnalysis: d.sentence_grammatical_analysis ?? undefined,
      verbPrepositionCase: d.verb_preposition_case ?? [],
      verbNoun: d.verb_noun ?? [],
      commonPhrases: d.common_phrases ?? [],
      idioms: d.idioms ?? [],
    },
    examplePairs,
    studyExampleIndex: defaultStudyExampleIndex(contentKind, examplePairs),
  });
}

export function noteForSave(draft: VocabularyNote) {
  return {
    ...draft,
    wordDetails: {
      ...draft.wordDetails,
      forms: draft.wordDetails.forms.filter((form) => form.value.trim()),
    },
  };
}

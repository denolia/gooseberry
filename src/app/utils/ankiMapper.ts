import {
  formatVerbForms,
  TranslationResponse,
} from "@/app/utils/translationSchema";
import { AnkiNote } from "@/app/utils/ankiSchema";
import { LanguageCodes, SourceLanguages } from "@/components/ui/Languages";

function isFinnishSourceLanguage(sourceLanguage?: string) {
  return (
    sourceLanguage === SourceLanguages.Finnish ||
    sourceLanguage === LanguageCodes[SourceLanguages.Finnish]
  );
}

/**
 * Converts a translation from history to word_set_item fields
 * Used when initially adding translation items to a word set
 */
export function mapTranslationToWordSetItem(
  translation: TranslationResponse,
  translationHistoryId: string,
  sourceLanguage?: string,
): {
  original: string;
  translation: string;
  wordForms: string;
  sample: string;
  sampleTranslation: string;
  comments: string;
  tags: string;
  sourceTranslationId: string;
} {
  const {
    original,
    translation: trans,
    details,
    example_usage,
    type,
  } = translation;
  const includeFinnishFields = isFinnishSourceLanguage(sourceLanguage);

  // Field 1: Original (with article for nouns)
  let originalField = original;
  if (type === "noun" && details.article) {
    originalField = `${details.article} ${original}`;
  }

  // Field 2: Translation
  const translationField = trans;

  // Field 3: Word forms (intelligent combination based on type)
  let wordFormsField = "";

  if (type === "verb" && details.verb_forms) {
    wordFormsField = formatVerbForms(details.verb_forms);
  } else if (type === "noun") {
    const parts: string[] = [];
    if (details.article) parts.push(details.article);
    if (details.plural && details.plural !== "-")
      parts.push(`Pl: ${details.plural}`);
    if (details.genitive && details.genitive !== "-")
      parts.push(`Gen: ${details.genitive}`);
    wordFormsField = parts.join(", ");
  }

  const registerCounterparts = includeFinnishFields
    ? [
        details.standard_form && details.standard_form !== original
          ? `Standard: ${details.standard_form}`
          : null,
        details.colloquial_form && details.colloquial_form !== original
          ? `Common colloquial: ${details.colloquial_form}`
          : null,
      ].filter((form): form is string => Boolean(form))
    : [];

  if (registerCounterparts.length > 0) {
    wordFormsField = [wordFormsField, ...registerCounterparts]
      .filter(Boolean)
      .join(" * ");
  }

  // Only complete examples belong in the study exercise.
  const allSamples = example_usage ?? [];

  const sampleField = allSamples
    .map((sample) => {
      if (includeFinnishFields && sample.language_variant === "standard") {
        return `Standard: ${sample.sample}`;
      }
      if (includeFinnishFields && sample.language_variant === "colloquial") {
        return `Common colloquial: ${sample.sample}`;
      }
      return sample.sample;
    })
    .join("; ");
  const sampleTranslationField = allSamples
    .map((s) => s.sample_translation)
    .join("; ");

  // Field 6: Comments (combine relevant metadata)
  const commentParts: string[] = [];
  if (details.literal_translation) {
    commentParts.push(`Literally “${details.literal_translation}”`);
  }
  if (
    details.alternative_translations &&
    details.alternative_translations.length > 0
  ) {
    commentParts.push(`Alt: ${details.alternative_translations.join(", ")}`);
  }
  if (details.usage_frequency) {
    commentParts.push(`Freq: ${details.usage_frequency}`);
  }
  if (details.stylistic_kind) {
    commentParts.push(`Style: ${details.stylistic_kind}`);
  }
  if (includeFinnishFields && details.language_variant) {
    commentParts.push(
      `Finnish register: ${details.language_variant.replace("-", " ")}`,
    );
  }
  if (details.sentence_grammatical_analysis) {
    commentParts.push(details.sentence_grammatical_analysis);
  }
  if (details.comments) {
    commentParts.push(details.comments);
  }

  const phrases = [
    ...(details.common_phrases ?? []),
    ...(details.idioms ?? []),
    ...(details.verb_preposition_case ?? []),
    ...(details.verb_noun ?? []),
  ];
  const seen = new Set(
    allSamples.map(
      ({ sample, sample_translation }) => `${sample} — ${sample_translation}`,
    ),
  );
  for (const { sample, sample_translation } of phrases) {
    const pair = `${sample} — ${sample_translation}`;
    if (sample.trim() && sample_translation.trim() && !seen.has(pair)) {
      commentParts.push(pair);
      seen.add(pair);
    }
  }
  const commentsField = commentParts.join(" | ");

  // Field 7: Tags (type)
  const tagsField = type || "other";

  return {
    original: originalField,
    translation: translationField,
    wordForms: wordFormsField,
    sample: sampleField,
    sampleTranslation: sampleTranslationField,
    comments: commentsField,
    tags: tagsField,
    sourceTranslationId: translationHistoryId,
  };
}

/**
 * Converts a word_set_item to an AnkiNote for export
 * Used when generating the .apkg file
 */
export function mapWordSetItemToAnkiNote(
  item: {
    id: string;
    ankiNoteGuid: string;
    original: string;
    translation: string;
    wordForms: string;
    sample: string;
    sampleTranslation: string;
    comments: string;
    tags: string;
  },
  includeSourceId?: boolean,
): AnkiNote {
  return {
    original: item.original,
    translation: item.translation,
    wordForms: item.wordForms,
    sample: item.sample,
    sampleTranslation: item.sampleTranslation,
    comments: item.comments,
    tags: item.tags,
    sourceId: includeSourceId ? item.id : "",
    guid: item.ankiNoteGuid,
  };
}

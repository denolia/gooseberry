import type { MessageKey } from "@/i18n/messages";
import type {
  ContentKind,
  VocabularyNote,
  WordDetails,
} from "@/lib/vocabulary/note";

export const STUDY_CARD_TEMPLATE_KEYS = [
  "recognition",
  "production",
  "word_forms",
  "type_answer",
  "example",
] as const;

export type StudyCardTemplateKey = (typeof STUDY_CARD_TEMPLATE_KEYS)[number];

export type StudyCardContent = {
  original: string;
  translation: string;
  wordForms: string | WordDetails["forms"];
  sample: string;
  sampleTranslation: string;
};

export type StudyCardContentField = keyof StudyCardContent;

export type StudyCardTemplate = {
  key: StudyCardTemplateKey;
  allowedKinds: readonly ContentKind[];
  labelKey: MessageKey;
  promptField: "original" | "translation" | "sampleTranslation";
  answerField: StudyCardContentField;
  requiredFields: readonly StudyCardContentField[];
  requiresTyping: boolean;
};

// Stable keys identify independently scheduled exercises, rather than copies of
// note content. Missing optional fields pause availability, not card identity.
export const STUDY_CARD_TEMPLATES: readonly StudyCardTemplate[] = [
  {
    key: "recognition",
    allowedKinds: ["word", "phrase", "sentence"],
    labelKey: "common.recognition",
    promptField: "original",
    answerField: "translation",
    requiredFields: ["original", "translation"],
    requiresTyping: false,
  },
  {
    key: "production",
    allowedKinds: ["word", "phrase", "sentence"],
    labelKey: "common.production",
    promptField: "translation",
    answerField: "original",
    requiredFields: ["original", "translation"],
    requiresTyping: false,
  },
  {
    key: "word_forms",
    allowedKinds: ["word"],
    labelKey: "importDeck.wordForms",
    promptField: "original",
    answerField: "wordForms",
    requiredFields: ["original", "wordForms"],
    requiresTyping: false,
  },
  {
    key: "type_answer",
    allowedKinds: ["word", "phrase"],
    labelKey: "common.typeTheSource",
    promptField: "translation",
    answerField: "original",
    requiredFields: ["original", "translation"],
    requiresTyping: true,
  },
  {
    key: "example",
    allowedKinds: ["word", "phrase"],
    labelKey: "common.exampleRecall",
    promptField: "sampleTranslation",
    answerField: "sample",
    requiredFields: ["sample", "sampleTranslation"],
    requiresTyping: false,
  },
];

export function isStudyCardTemplateKey(
  value: unknown,
): value is StudyCardTemplateKey {
  return STUDY_CARD_TEMPLATE_KEYS.some((key) => key === value);
}

export function getStudyCardTemplate(
  key: StudyCardTemplateKey,
): StudyCardTemplate {
  return STUDY_CARD_TEMPLATES.find((template) => template.key === key)!;
}

export function getAllowedStudyCardTemplateKeys(
  kind: ContentKind,
): StudyCardTemplateKey[] {
  return STUDY_CARD_TEMPLATES.filter((template) =>
    template.allowedKinds.includes(kind),
  ).map((template) => template.key);
}

// Anki imports without an explicit kind start as words.
export function getApplicableStudyCardTemplateKeys(
  content: StudyCardContent,
  kind: ContentKind = "word",
): StudyCardTemplateKey[] {
  return getAllowedStudyCardTemplateKeys(kind).filter((key) =>
    getStudyCardTemplate(key).requiredFields.every((field) => {
      const value = content[field];
      return typeof value === "string" ? !!value.trim() : value.length > 0;
    }),
  );
}

export function getApplicableNoteTemplateKeys(
  note: VocabularyNote,
): StudyCardTemplateKey[] {
  const example =
    note.studyExampleIndex === null
      ? undefined
      : note.examplePairs[note.studyExampleIndex];
  return getApplicableStudyCardTemplateKeys(
    {
      original: note.original,
      translation: note.translation,
      wordForms: note.wordDetails.forms,
      sample: example?.sample ?? "",
      sampleTranslation: example?.translation ?? "",
    },
    note.contentKind,
  );
}

import type { VocabularyNote } from "./note";

type StudyNote = Pick<
  VocabularyNote,
  "contentKind" | "wordDetails" | "examplePairs" | "studyExampleIndex"
>;

// Project once for every study response. Only the editor needs all examples,
// the selection index, tags, personal notes and the full translation details.
export function studyContent(note: StudyNote) {
  const { contentKind, wordDetails, examplePairs, studyExampleIndex } = note;
  const word = contentKind === "word";
  const example =
    contentKind !== "sentence" && studyExampleIndex !== null
      ? examplePairs[studyExampleIndex]
      : undefined;
  return {
    wordForms: word ? wordDetails.forms : [],
    sample: example?.sample ?? "",
    colloquial: example?.colloquial,
    sampleTranslation: example?.translation ?? "",
    details: {
      literalTranslation: wordDetails.literalTranslation,
      alternativeTranslations: wordDetails.alternativeTranslations,
      stylisticKind: wordDetails.stylisticKind,
      languageVariant: wordDetails.languageVariant,
      ...(word && {
        usage: wordDetails.usage,
        usageFrequency: wordDetails.usageFrequency,
      }),
    },
  };
}

export type StudyContent = ReturnType<typeof studyContent>;

// Anki and compact list previews use plain text fields.
export function studyFields(note: StudyNote) {
  const { wordForms, sample, colloquial, sampleTranslation } =
    studyContent(note);
  return {
    wordForms: wordForms.map((form) => form.value).join(" · "),
    sample: [sample, colloquial].filter(Boolean).join("\n"),
    sampleTranslation,
  };
}

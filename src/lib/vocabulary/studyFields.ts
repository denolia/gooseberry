import type { VocabularyNote } from "./note";

export function studyFields(
  note: Pick<
    VocabularyNote,
    "contentKind" | "wordDetails" | "examplePairs" | "studyExampleIndex"
  >,
) {
  const example =
    note.contentKind !== "sentence" && note.studyExampleIndex !== null
      ? note.examplePairs[note.studyExampleIndex]
      : undefined;
  return {
    wordForms:
      note.contentKind === "word"
        ? note.wordDetails.forms.map((form) => form.value).join(" · ")
        : "",
    sample: example
      ? [example.sample, example.colloquial].filter(Boolean).join("\n")
      : "",
    sampleTranslation: example?.translation ?? "",
  };
}

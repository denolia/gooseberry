import type { ReactNode } from "react";
import { useI18n } from "@/i18n/client";
import type { StudyCardTemplate } from "@/lib/review/templates";
import type { StudyContent } from "@/lib/vocabulary/studyFields";
import { typedAnswerDiff } from "./exercises";
import styles from "./ReviewSession.module.css";

export function StudyAnswer({
  card,
  template,
  typedAnswer,
  answerLanguage,
  audio,
}: {
  card: StudyContent & {
    original: string;
    translation: string;
    sourceLang: string;
    targetLang: string;
  };
  template: StudyCardTemplate;
  typedAnswer: string;
  answerLanguage: string;
  audio: ReactNode;
}) {
  const { t, locale } = useI18n();
  const {
    original,
    translation,
    sourceLang,
    targetLang,
    sample,
    colloquial,
    sampleTranslation,
    wordForms,
  } = card;
  const isExample = template.key === "example";
  const isForms = template.key === "word_forms";
  const typedComparison = template.requiresTyping
    ? typedAnswerDiff(typedAnswer, original, answerLanguage)
    : null;

  const forms = wordForms.length > 0 && (
    <span className={styles.forms} lang={sourceLang}>
      {wordForms.map(({ label, value }, index) => (
        <span key={index}>
          {label && (
            <span className={styles.contentLabel} lang={locale}>
              {t(`cardEditor.${label}`)}{" "}
            </span>
          )}
          {value}
        </span>
      ))}
    </span>
  );

  const wording = colloquial ? (
    <span className={styles.variants} lang={sourceLang}>
      <span>
        <span className={styles.contentLabel} lang={locale}>
          {t("cardEditor.standard")}{" "}
        </span>
        {sample}
      </span>
      <span>
        <span className={styles.contentLabel} lang={locale}>
          {t("cardEditor.colloquial")}{" "}
        </span>
        {colloquial}
      </span>
    </span>
  ) : (
    sample
  );

  let answer: ReactNode;
  if (typedComparison) {
    answer = typedComparison.expected.map((part, index) =>
      part.changed ? (
        <ins className={styles.correctText} key={index}>
          {part.value}
        </ins>
      ) : (
        <span key={index}>{part.value}</span>
      ),
    );
  } else if (isExample) {
    answer = wording;
  } else if (isForms) {
    answer = forms;
  } else {
    answer = template.answerField === "original" ? original : translation;
  }

  return (
    <div className={styles.answerSide}>
      {typedComparison && (
        <div
          className={styles.answerComparison}
          role="status"
          aria-label={
            typedComparison.matches
              ? t("reviewSession.yourAnswerMatches")
              : t("reviewSession.yourAnswerDiffers")
          }
        >
          <p className={styles.sideLabel}>{t("reviewSession.yourAnswer")}</p>
          <p
            className={`${styles.enteredAnswer} ${
              typedComparison.matches ? styles.matchedAnswer : ""
            }`}
            lang={answerLanguage}
          >
            {typedComparison.entered.length
              ? typedComparison.entered.map((part, index) =>
                  part.changed ? (
                    <del className={styles.incorrectText} key={index}>
                      {part.value}
                    </del>
                  ) : (
                    <span key={index}>{part.value}</span>
                  ),
                )
              : t("reviewSession.noAnswerEntered")}
          </p>
        </div>
      )}

      <div
        className={`${styles.wordRow} ${audio ? styles.wordRowWithAudio : ""}`}
      >
        <h2 lang={answerLanguage}>{answer}</h2>
        {audio}
      </div>
      {(isForms || isExample) && (
        <p className={styles.answerContext}>
          {isExample && original && <span lang={sourceLang}>{original}</span>}
          {translation && <span lang={targetLang}>{translation}</span>}
        </p>
      )}
      {!isForms && forms}
      {!isExample && sample && (
        <div className={styles.example}>
          <p lang={sourceLang}>{wording}</p>
          <p lang={targetLang}>{sampleTranslation}</p>
        </div>
      )}
    </div>
  );
}

export function StudyDetails({
  details,
  targetLang,
}: {
  details: StudyContent["details"];
  targetLang: string;
}) {
  const { t, locale } = useI18n();
  const {
    alternativeTranslations,
    literalTranslation,
    usage,
    usageFrequency,
    stylisticKind,
    languageVariant,
  } = details;
  const frequency = {
    "✅": "reviewSession.common",
    "⚠️": "reviewSession.lessCommon",
    "❌": "reviewSession.rare",
  } as const;
  const rows = [
    {
      label: t("reviewSession.alternatives"),
      value: alternativeTranslations?.join(", "),
      lang: targetLang,
    },
    {
      label: t("reviewSession.literalMeaning"),
      value: literalTranslation,
      lang: targetLang,
    },
    { label: t("common.usageNotes"), value: usage, lang: targetLang },
    {
      label: t("reviewSession.frequency"),
      value: usageFrequency && t(frequency[usageFrequency]),
    },
    {
      label: t("reviewSession.style"),
      value: stylisticKind && t(`grammar.${stylisticKind}`),
    },
    {
      label: t("reviewSession.register"),
      value:
        languageVariant &&
        t(
          languageVariant === "register-neutral"
            ? "grammar.register_neutral"
            : `grammar.${languageVariant}`,
        ),
    },
  ].filter((row) => row.value?.trim());
  if (!rows.length) return null;
  return (
    <details className={styles.details}>
      <summary>{t("reviewSession.moreDetails")}</summary>
      <dl>
        {rows.map(({ label, value, lang }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd lang={lang ?? locale}>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

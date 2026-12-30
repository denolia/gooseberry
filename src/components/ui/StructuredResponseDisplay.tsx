"use client";
import { useI18n } from "@/i18n/client";

import styles from "./StructuredResponseDisplay.module.css";
import {
  formatVerbForms,
  TranslationResponse,
} from "@/app/utils/translationSchema";
import { TranslationCard } from "@/components/anki/TranslationCard";
import { useState } from "react";
import dynamic from "next/dynamic";
import type { WordChatContext } from "@/app/utils/wordChat";
import {
  isSourceLanguageCode,
  isTargetLanguageCode,
  LanguageCodes,
  SourceLanguages,
} from "@/components/ui/Languages";
import { SourceAudioButton } from "@/components/ui/SourceAudioButton";

const WordChatDialog = dynamic(
  () => import("@/components/chat/WordChatDialog"),
);

function hasValue(line: string | null | undefined | null): line is string {
  if (!line || line === "-") {
    return false;
  }
  return true;
}

export function StructuredResponseDisplay({
  response,
  sourceLang,
  targetLang,
}: {
  response: TranslationResponse;
  sourceLang?: string;
  targetLang?: string;
}) {
  const { t } = useI18n();
  const [isRawVisible, setIsRawVisible] = useState(false);
  const [chat, setChat] = useState<WordChatContext | null>(null);

  const toggleRawVisibility = () => setIsRawVisible(!isRawVisible);

  const { original, translation, details, example_usage } = response;
  const context =
    isSourceLanguageCode(sourceLang) && isTargetLanguageCode(targetLang)
      ? { word: original, translation, sourceLang, targetLang }
      : null;
  const verbForms = formatVerbForms(details.verb_forms);
  const isFinnishSource =
    sourceLang === SourceLanguages.Finnish ||
    sourceLang === LanguageCodes[SourceLanguages.Finnish];
  const spokenOriginal =
    hasValue(details.article) && response.type === "noun"
      ? `${details.article} ${original}`
      : original;

  return (
    <div className={styles.structuredResponse}>
      <TranslationCard
        key={JSON.stringify([response, sourceLang, targetLang])}
        response={response}
        sourceLang={sourceLang}
        targetLang={targetLang}
        actions={
          context
            ? [
                {
                  label: t("wordChat.ask"),
                  onSelect: () => setChat({ ...context, mode: "ask" }),
                },
                {
                  label: t("wordChat.etymology"),
                  onSelect: () => setChat({ ...context, mode: "etymology" }),
                },
              ]
            : []
        }
      >
        <h2>
          {hasValue(details.article) &&
            response.type === "noun" &&
            `${details.article} `}
          {original}
        </h2>
        <SourceAudioButton
          key={`${spokenOriginal}:${sourceLang ?? ""}`}
          text={spokenOriginal}
          sourceLanguage={sourceLang}
        />
        <h3>{translation}</h3>
        {!!details.alternative_translations?.length && (
          <div>{details.alternative_translations.join(", ")}</div>
        )}
        {hasValue(details.literal_translation) && (
          <div>
            {t("structuredResponseDisplay.literalTranslation", {
              value: details.literal_translation,
            })}
          </div>
        )}
      </TranslationCard>
      {chat && <WordChatDialog context={chat} onClose={() => setChat(null)} />}

      {/* Details Section */}
      {details && (
        <div className={styles.details}>
          <div>
            {hasValue(details.plural) && (
              <span>
                {t("structuredResponseDisplay.plural")} {details.plural},{" "}
              </span>
            )}
            {hasValue(details.genitive) && (
              <span>
                {t("structuredResponseDisplay.genitive")} {details.genitive}
              </span>
            )}
            {isFinnishSource && hasValue(details.standard_form) && (
              <div>
                {t("structuredResponseDisplay.standard")}{" "}
                {details.standard_form}
              </div>
            )}
            {isFinnishSource && hasValue(details.colloquial_form) && (
              <div>
                {t("structuredResponseDisplay.commonColloquial")}{" "}
                {details.colloquial_form}
              </div>
            )}
          </div>

          {verbForms && <div className={styles.paragraph}>{verbForms}</div>}

          {hasValue(details.sentence_grammatical_analysis) && (
            <div className={styles.paragraph}>
              <h4>{t("structuredResponseDisplay.analysis")}</h4>
              <div className={styles.rawResponseContent}>
                <div>{details.sentence_grammatical_analysis}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Example Usage Section */}
      {!!example_usage?.length && (
        <div className={styles.paragraph}>
          <h4>{t("wordSetManager.examples")}</h4>
          <div>
            {example_usage.map((example, index) => (
              <div key={index}>
                {example.colloquial && (
                  <strong>{t("structuredResponseDisplay.standard")} </strong>
                )}
                <span className={styles.italic}>{example.sample}</span>
                {example.colloquial && (
                  <>
                    <br />
                    <strong>
                      {t("structuredResponseDisplay.commonColloquial")}{" "}
                    </strong>
                    <span className={styles.italic}>{example.colloquial}</span>
                  </>
                )}
                {" — "}
                {example.translation}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.secondaryDetails}>
        {details.verb_preposition_case &&
          details.verb_preposition_case.length > 0 && (
            <div className={styles.paragraph}>
              <h4>{t("structuredResponseDisplay.verbPrepCase")}</h4>
              {details.verb_preposition_case.map((phrase, index) => (
                <div key={index}>
                  {phrase.sample} - {phrase.translation}
                </div>
              ))}
            </div>
          )}
        {details.verb_noun && details.verb_noun.length > 0 && (
          <div className={styles.paragraph}>
            <h4>{t("structuredResponseDisplay.verbNoun")}</h4>
            {details.verb_noun.map((phrase, index) => (
              <div key={index}>
                {phrase.sample} - {phrase.translation}
              </div>
            ))}
          </div>
        )}
        {details.common_phrases && details.common_phrases.length > 0 && (
          <div className={styles.paragraph}>
            <h4>{t("structuredResponseDisplay.commonPhrases")}</h4>
            {details.common_phrases.map((phrase, index) => (
              <div key={index}>
                {phrase.sample} - {phrase.translation}
              </div>
            ))}
          </div>
        )}
        {details.idioms && details.idioms.length > 0 && (
          <div className={styles.paragraph}>
            <h4>{t("structuredResponseDisplay.idioms")}</h4>
            {details.idioms.map((idiom, index) => (
              <div key={index}>
                {idiom.sample} - {idiom.translation}
              </div>
            ))}
          </div>
        )}

        {(response.type ||
          details.usage_frequency ||
          details.stylistic_kind ||
          (isFinnishSource && details.language_variant) ||
          details.comments) && (
          <div className={styles.paragraph}>
            {response.type && (
              <div>
                {t("structuredResponseDisplay.type")}{" "}
                {t(`grammar.${response.type}`)}
              </div>
            )}
            {details.usage_frequency && (
              <div>
                {t("structuredResponseDisplay.frequency")}{" "}
                {details.usage_frequency}
              </div>
            )}
            {details.stylistic_kind && (
              <div>
                {t("structuredResponseDisplay.style")}{" "}
                {t(`grammar.${details.stylistic_kind}`)}
              </div>
            )}
            {isFinnishSource && details.language_variant && (
              <div>
                {t("structuredResponseDisplay.finnishRegister")}{" "}
                {t(
                  (
                    {
                      standard: "grammar.standard",
                      colloquial: "grammar.colloquial",
                      "register-neutral": "grammar.register_neutral",
                    } as const
                  )[details.language_variant],
                )}
              </div>
            )}
            {details.comments && (
              <div>
                {t("structuredResponseDisplay.comments")} {details.comments}
              </div>
            )}
          </div>
        )}

        <div className={styles.rawResponse}>
          {isRawVisible && (
            <div className={styles.rawResponseContent}>
              <div>{JSON.stringify(response, null, 2)}</div>
            </div>
          )}
          <div className={styles.rawResponseActions}>
            <button
              type="button"
              onClick={toggleRawVisibility}
              className={styles.toggleButton}
              aria-expanded={isRawVisible}
              aria-label={
                isRawVisible
                  ? t("structuredResponseDisplay.hideRawResponse")
                  : t("structuredResponseDisplay.showRawResponse")
              }
              title={
                isRawVisible
                  ? t("structuredResponseDisplay.hideRawResponse")
                  : t("structuredResponseDisplay.showRawResponse")
              }
            >
              <span aria-hidden="true">&lt;/&gt;</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

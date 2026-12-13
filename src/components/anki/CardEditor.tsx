"use client";
import { useI18n } from "@/i18n/client";

import { useId, useState } from "react";
import {
  ContentKindSchema,
  editExamples,
  isCompleteExample,
  type VocabularyNote,
  type WordDetails,
} from "@/lib/vocabulary/note";
import styles from "./CardEditor.module.css";

export function CardEditor({
  value,
  onChange,
  disabled = false,
  allowIncomplete = false,
}: {
  value: VocabularyNote;
  onChange: (value: VocabularyNote) => void;
  disabled?: boolean;
  allowIncomplete?: boolean;
}) {
  const { t } = useI18n();
  const [editingExamples, setEditingExamples] = useState(false);
  const examplesId = useId();

  const { forms } = value.wordDetails;
  const setForms = (forms: WordDetails["forms"]) =>
    onChange({ ...value, wordDetails: { ...value.wordDetails, forms } });
  function field(
    key: "original" | "translation" | "comments" | "tags",
    label: string,
  ) {
    return (
      <label className={styles.field}>
        {label}
        <textarea
          rows={key === "comments" ? 2 : 1}
          value={value[key]}
          onChange={(e) => onChange({ ...value, [key]: e.target.value })}
          required={
            !allowIncomplete && (key === "original" || key === "translation")
          }
        />
      </label>
    );
  }
  return (
    <fieldset className={styles.editor} disabled={disabled}>
      <legend className={styles.legend}>{t("cardEditor.cardContent")}</legend>
      <label className={styles.field}>
        {t("cardEditor.kind")}
        <select
          value={value.contentKind}
          onChange={(e) =>
            onChange({
              ...value,
              contentKind: ContentKindSchema.parse(e.target.value),
            })
          }
        >
          {ContentKindSchema.options.map((kind) => (
            <option key={kind} value={kind}>
              {t(`cardEditor.${kind}`)}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.columns}>
        {field("original", t("cardEditor.wordFront"))}
        {field("translation", t("cardEditor.translationBack"))}
      </div>
      <div className={styles.exampleHeading}>
        <span>
          {t("cardEditor.examples")} <small>{value.examplePairs.length}</small>
        </span>
        <button
          type="button"
          aria-expanded={editingExamples}
          aria-controls={examplesId}
          aria-label={
            editingExamples
              ? t("cardEditor.closeExampleControls")
              : t("cardEditor.editExamples")
          }
          onClick={() => setEditingExamples(!editingExamples)}
        >
          {editingExamples ? t("cardEditor.close") : t("cardEditor.edit")}
        </button>
      </div>
      <div className={styles.examples} id={examplesId}>
        {value.examplePairs.length === 0 && (
          <p className={styles.hint}>{t("cardEditor.noExamplesOnThisCard")}</p>
        )}
        {value.contentKind !== "sentence" && value.examplePairs.length > 0 && (
          <fieldset className={styles.selection}>
            <legend>{t("cardEditor.useForStudy")}</legend>
            <label>
              <input
                type="radio"
                name={examplesId}
                checked={value.studyExampleIndex === null}
                onChange={() => onChange({ ...value, studyExampleIndex: null })}
              />
              {t("cardEditor.noExample")}
            </label>
            {value.examplePairs.map(
              (example, index) =>
                isCompleteExample(example) && (
                  <label key={index}>
                    <input
                      type="radio"
                      name={examplesId}
                      checked={value.studyExampleIndex === index}
                      onChange={() =>
                        onChange({ ...value, studyExampleIndex: index })
                      }
                    />
                    {t("cardEditor.example")} {index + 1}
                  </label>
                ),
            )}
          </fieldset>
        )}
        {value.examplePairs.map((example, index) => (
          <div className={styles.columns} key={index}>
            <div className={styles.field}>
              <div className={styles.exampleLabel}>
                <label htmlFor={`${examplesId}-${index}`}>
                  {t("cardEditor.example")} {index + 1}
                </label>
                {editingExamples && (
                  <button
                    type="button"
                    className={styles.removeButton}
                    aria-label={t("cardEditor.removeExampleValue", {
                      value0: index + 1,
                    })}
                    onClick={() =>
                      onChange(editExamples(value, { type: "remove", index }))
                    }
                  >
                    ×
                  </button>
                )}
              </div>
              <textarea
                id={`${examplesId}-${index}`}
                rows={2}
                value={example.sample}
                onChange={(e) =>
                  onChange(
                    editExamples(value, {
                      type: "update",
                      index,
                      changes: { sample: e.target.value },
                    }),
                  )
                }
              />
              {(editingExamples || example.colloquial) && (
                <label className={styles.field}>
                  {t("cardEditor.colloquialWording")}
                  <textarea
                    rows={2}
                    value={example.colloquial ?? ""}
                    onChange={(e) =>
                      onChange(
                        editExamples(value, {
                          type: "update",
                          index,
                          changes: { colloquial: e.target.value },
                        }),
                      )
                    }
                  />
                </label>
              )}
            </div>
            <label className={styles.field}>
              <span className={styles.exampleLabel}>
                {t("cardEditor.translation")}
              </span>
              <textarea
                rows={2}
                value={example.translation}
                onChange={(e) =>
                  onChange(
                    editExamples(value, {
                      type: "update",
                      index,
                      changes: { translation: e.target.value },
                    }),
                  )
                }
              />
            </label>
          </div>
        ))}
        {editingExamples && value.examplePairs.length < 20 && (
          <button
            type="button"
            className={styles.addExample}
            onClick={() =>
              onChange(
                editExamples(value, {
                  type: "add",
                  example: { sample: "", translation: "" },
                }),
              )
            }
          >
            {t("cardEditor.addExample")}
          </button>
        )}
      </div>
      <details className={styles.more}>
        <summary>{t("cardEditor.wordFormsNotesTags")}</summary>
        <div className={styles.extras}>
          {forms.map((form, index) => (
            <div className={styles.formRow} key={index}>
              <label className={styles.field}>
                {form.label
                  ? t(`cardEditor.${form.label}`)
                  : t("importDeck.wordForms")}
                <textarea
                  rows={1}
                  value={form.value}
                  onChange={(e) =>
                    setForms(
                      forms.map((entry, i) =>
                        i === index
                          ? { ...entry, value: e.target.value }
                          : entry,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                onClick={() => setForms(forms.filter((_, i) => i !== index))}
              >
                {t("cardEditor.removeForm")}
              </button>
            </div>
          ))}
          <button
            type="button"
            className={styles.addExample}
            onClick={() => setForms([...forms, { value: "" }])}
          >
            {t("cardEditor.addForm")}
          </button>
          {field("comments", t("common.notes"))}
          {field("tags", t("cardEditor.tagsSeparatedBySpaces"))}
        </div>
      </details>
    </fieldset>
  );
}

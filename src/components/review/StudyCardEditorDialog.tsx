"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { messageFromError } from "@/i18n/errors";
import type { UiMessage } from "@/i18n/messages";
import { SavedCardEditor } from "@/components/anki/SavedCardEditor";
import {
  loadNote,
  type EditableNote,
  type SavedNote,
} from "@/components/anki/noteClient";
import styles from "./ReviewSession.module.css";

export function StudyCardEditorDialog({
  setId,
  itemId,
  onSaved,
  onCancel,
}: {
  setId: string;
  itemId: string;
  onSaved: (item: SavedNote) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [item, setItem] = useState<EditableNote | null>(null);
  const [error, setError] = useState<UiMessage | null>(null);

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    const controller = new AbortController();
    loadNote(setId, itemId, controller.signal).then(
      (note) => {
        if (!controller.signal.aborted) setItem(note);
      },
      (cause) => {
        if (!controller.signal.aborted)
          setError(messageFromError(cause, "errors.failedToLoadItems"));
      },
    );
    return () => {
      controller.abort();
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, [setId, itemId]);

  return (
    <dialog
      ref={dialog}
      className={styles.editDialog}
      aria-labelledby="study-edit-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!dialog.current?.querySelector('form[aria-busy="true"]'))
          onCancel();
      }}
    >
      <h2 id="study-edit-title">{t("wordSetManager.editCard")}</h2>
      {item ? (
        <SavedCardEditor
          item={item}
          setId={setId}
          onCancel={onCancel}
          onSaved={onSaved}
        />
      ) : (
        <>
          {error ? (
            <p role="alert">{t(error.key, error.values)}</p>
          ) : (
            <p role="status">{t("importDeck.loading")}</p>
          )}
          <button type="button" onClick={onCancel}>
            {t("moveWordDialog.cancel")}
          </button>
        </>
      )}
    </dialog>
  );
}

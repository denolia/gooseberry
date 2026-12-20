"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { messageFromError } from "@/i18n/errors";
import type { UiMessage } from "@/i18n/messages";
import { noteContent } from "@/lib/vocabulary/note";
import { CardEditor } from "./CardEditor";
import { NoteSaveError } from "./NoteSaveError";
import { saveNote, type EditableNote, type SavedNote } from "./noteClient";
import styles from "./SavedCardEditor.module.css";

export function SavedCardEditor({
  setId,
  item,
  onSaved,
  onCancel,
  onReload,
}: {
  setId: string;
  item: EditableNote;
  onSaved: (item: SavedNote) => void;
  onCancel: () => void;
  onReload?: (item: EditableNote) => void;
}) {
  const { t } = useI18n();
  // Keep the draft and revision together even if the parent refreshes its list.
  const [base, setBase] = useState(item);
  const [draft, setDraft] = useState(() => noteContent(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UiMessage | null>(null);
  const canSave =
    !busy &&
    (base.allowIncomplete ||
      (draft.original.trim() && draft.translation.trim()));

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveNote(setId, draft, base));
    } catch (err) {
      setError(messageFromError(err, "errors.failedToUpdateItem"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={styles.form}
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <CardEditor
        value={draft}
        onChange={setDraft}
        disabled={busy}
        allowIncomplete={base.allowIncomplete}
      />
      {error && (
        <NoteSaveError
          error={error}
          setId={setId}
          itemId={base.id}
          busy={busy}
          setBusy={setBusy}
          onReload={(latest) => {
            setBase(latest);
            setDraft(noteContent(latest));
            setError(null);
            onReload?.(latest);
          }}
        />
      )}
      <div className={styles.actions}>
        <button type="submit" disabled={!canSave} className={styles.save}>
          {busy
            ? t("premiumTierControl.saving")
            : t("translationCard.saveChanges")}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          {t("moveWordDialog.cancel")}
        </button>
      </div>
    </form>
  );
}

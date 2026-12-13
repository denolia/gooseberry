import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { messageFromError } from "@/i18n/errors";
import type { UiMessage } from "@/i18n/messages";
import { loadNote, type EditableNote } from "./noteClient";
import styles from "./SavedCardEditor.module.css";

export function NoteSaveError({
  error,
  setId,
  itemId,
  busy,
  setBusy,
  onReload,
}: {
  error: UiMessage;
  setId: string;
  itemId?: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onReload: (item: EditableNote) => void;
}) {
  const { t } = useI18n();
  const [reloadError, setReloadError] = useState<UiMessage | null>(null);

  async function reload() {
    if (!itemId || busy) return;
    setBusy(true);
    setReloadError(null);
    try {
      onReload(await loadNote(setId, itemId));
    } catch (err) {
      setReloadError(messageFromError(err, "errors.failedToLoadItems"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="alert" className={styles.error}>
      {t(error.key, error.values)}
      {error.key === "errors.cardEditConflict" && itemId && (
        <>
          <button type="button" disabled={busy} onClick={reload}>
            {t("cardEditor.reloadSavedVersion")}
          </button>
          {reloadError && t(reloadError.key, reloadError.values)}
        </>
      )}
    </div>
  );
}

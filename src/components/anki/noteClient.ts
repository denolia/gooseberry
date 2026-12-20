import { noteForSave } from "@/app/utils/cardDraft";
import { errorFromResponse } from "@/i18n/errors";
import type { VocabularyNote } from "@/lib/vocabulary/note";

type Revision = { id: string; contentRevision: number };
export type SavedNote = VocabularyNote & Revision;
export type EditableNote = SavedNote & { allowIncomplete: boolean };

export async function loadNote(
  setId: string,
  itemId: string,
  signal?: AbortSignal,
): Promise<EditableNote> {
  const response = await fetch(`/api/word-sets/${setId}/items/${itemId}`, {
    cache: "no-store",
    signal,
  });
  const data = await response.json();
  if (!response.ok) throw errorFromResponse(data, "errors.failedToLoadItems");
  return data.item;
}

export async function deleteNote(setId: string, itemId: string) {
  const response = await fetch(`/api/word-sets/${setId}/items`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ itemId }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw errorFromResponse(body, "errors.failedToDeleteItem");
  }
}

export async function saveNote(
  setId: string,
  draft: VocabularyNote,
  destination: Revision | { sourceLang?: string; targetLang?: string },
): Promise<SavedNote> {
  const card = noteForSave(draft);
  const updating = "id" in destination;
  const response = await fetch(`/api/word-sets/${setId}/items`, {
    method: updating ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      updating
        ? {
            itemId: destination.id,
            contentRevision: destination.contentRevision,
            ...card,
          }
        : { card, ...destination },
    ),
  });
  const data = await response.json();
  if (!response.ok) throw errorFromResponse(data, "errors.couldNotSaveCard");
  return data.item;
}

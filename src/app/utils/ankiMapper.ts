import type { AnkiNote } from "@/app/utils/ankiSchema";
import type { VocabularyNote } from "@/lib/vocabulary/note";
import { studyFields } from "@/lib/vocabulary/studyFields";

export function mapWordSetItemToAnkiNote(
  item: VocabularyNote & { id: string; ankiNoteGuid: string },
  includeSourceId?: boolean,
): AnkiNote {
  return {
    original: item.original,
    translation: item.translation,
    ...studyFields(item),
    comments: item.comments,
    tags: item.tags,
    sourceId: includeSourceId ? item.id : "",
    guid: item.ankiNoteGuid,
  };
}

import { MessageError } from "@/i18n/errors";
import type { ErrorMessageKey, MessageValues } from "@/i18n/messages";
import { getDb } from "@/db/drizzle";
import { currentItemColumns, wordSet, wordSetItem } from "@/db/schema";
import { and, eq, desc, sql } from "drizzle-orm";
import { insertStudyCards } from "@/db/writeStudyCards";
import {
  noteContent,
  VocabularyNoteSchema,
  NewVocabularyNoteSchema,
  type VocabularyNote,
} from "@/lib/vocabulary/note";

export async function createWordSet(input: {
  userId: string;
  name: string;
  sourceLang: string;
  targetLang: string;
}) {
  const db = getDb();
  const [set] = await db
    .insert(wordSet)
    .values({
      userId: input.userId,
      name: input.name,
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
    })
    .returning();

  return set;
}

export async function listWordSets(userId: string) {
  const db = getDb();
  return db
    .select()
    .from(wordSet)
    .where(eq(wordSet.userId, userId))
    .orderBy(desc(wordSet.updatedAt));
}

export async function getWordSet(id: string, userId: string) {
  const db = getDb();
  const [set] = await db
    .select()
    .from(wordSet)
    .where(and(eq(wordSet.id, id), eq(wordSet.userId, userId)))
    .limit(1);

  return set ?? null;
}

export async function getWordSetById(id: string) {
  const db = getDb();
  const [set] = await db
    .select()
    .from(wordSet)
    .where(eq(wordSet.id, id))
    .limit(1);

  return set ?? null;
}

export async function updateWordSet(
  id: string,
  userId: string,
  updates: {
    name?: string;
    sourceLang?: string;
    targetLang?: string;
  },
) {
  const db = getDb();
  const [set] = await db
    .update(wordSet)
    .set({ ...updates, updatedAt: new Date() })
    .where(and(eq(wordSet.id, id), eq(wordSet.userId, userId)))
    .returning();

  return set ?? null;
}

export async function deleteWordSet(id: string, userId: string) {
  const db = getDb();
  await db
    .delete(wordSet)
    .where(and(eq(wordSet.id, id), eq(wordSet.userId, userId)));
}

type SavedNote = VocabularyNote & {
  id: string;
  contentRevision: number;
};

const savedColumns = sql`id, content_revision AS "contentRevision",
  original, translation, tags, comments, content_kind AS "contentKind",
  word_details AS "wordDetails", example_pairs AS "examplePairs",
  study_example_index AS "studyExampleIndex"`;

// Lock the destination before taking the snapshot used for duplicate detection
// and append positions. Neon executes both statements in one transaction.
export async function addItemsToWordSet(
  set: Pick<
    typeof wordSet.$inferSelect,
    "id" | "userId" | "sourceLang" | "targetLang"
  >,
  items: Array<{
    note: VocabularyNote;
    ankiNoteGuid: string;
    sourceTranslationId?: string;
  }>,
) {
  if (!items.length) return [];
  const input = items.map(({ note, ...meta }) => ({
    ...meta,
    note: NewVocabularyNoteSchema.parse(note),
  }));
  const owned = sql`id = ${set.id} AND user_id = ${set.userId}
    AND source_lang = ${set.sourceLang} AND target_lang = ${set.targetLang}`;
  const db = getDb();
  const [, result] = await db.batch([
    db.execute(sql`SELECT id FROM word_set WHERE ${owned} FOR UPDATE`),
    db.execute<SavedNote & { inserted: boolean }>(sql`
      WITH candidates AS (
        SELECT entry->'note' AS note, entry->>'ankiNoteGuid' AS guid,
          (entry->>'sourceTranslationId')::uuid AS history_id, ord
        FROM jsonb_array_elements(${JSON.stringify(input)}::jsonb) WITH ORDINALITY AS rows(entry, ord)
        WHERE EXISTS (SELECT 1 FROM word_set WHERE ${owned})
      ), matches AS (
        SELECT c.*, existing.id AS duplicate_id
        FROM candidates c LEFT JOIN LATERAL (
          SELECT id FROM word_set_item i WHERE i.word_set_id = ${set.id} AND (
            (c.history_id IS NOT NULL AND i.source_translation_id = c.history_id)
            OR (c.history_id IS NULL AND i.original = c.note->>'original'
              AND i.translation = c.note->>'translation' AND i.tags = c.note->>'tags'
              AND i.comments = c.note->>'comments' AND i.content_kind = c.note->>'contentKind'
              AND i.word_details = c.note->'wordDetails' AND i.example_pairs = c.note->'examplePairs')
          ) ORDER BY i.position, i.id LIMIT 1
        ) existing ON true
      ), written AS (
        INSERT INTO word_set_item (word_set_id, anki_note_guid, source_translation_id, position,
          original, translation, tags, comments, content_kind, word_details, example_pairs, study_example_index)
        SELECT ${set.id}::uuid, guid, history_id,
          (SELECT COALESCE(MAX(position), -1) FROM word_set_item WHERE word_set_id = ${set.id})
            + row_number() OVER (ORDER BY ord),
          note->>'original', note->>'translation', note->>'tags', note->>'comments',
          note->>'contentKind', note->'wordDetails', note->'examplePairs', (note->>'studyExampleIndex')::integer
        FROM matches WHERE duplicate_id IS NULL RETURNING *
      ), cards AS (${insertStudyCards("written")})
      SELECT ${savedColumns}, true AS inserted FROM written
      UNION ALL
      SELECT ${savedColumns}, false AS inserted FROM word_set_item
      WHERE id IN (SELECT duplicate_id FROM matches)`),
  ]);
  return result.rows;
}

export async function getWordSetItems(wordSetId: string) {
  const db = getDb();
  return db
    .select(currentItemColumns)
    .from(wordSetItem)
    .where(eq(wordSetItem.wordSetId, wordSetId))
    .orderBy(wordSetItem.position);
}

export async function getWordSetItem(itemId: string) {
  const db = getDb();
  const [item] = await db
    .select(currentItemColumns)
    .from(wordSetItem)
    .where(eq(wordSetItem.id, itemId))
    .limit(1);

  return item ?? null;
}

export async function getEditableWordSetItem(
  userId: string,
  wordSetId: string,
  itemId: string,
) {
  const [row] = await getDb()
    .select({ item: currentItemColumns })
    .from(wordSetItem)
    .innerJoin(wordSet, eq(wordSet.id, wordSetItem.wordSetId))
    .where(
      and(
        eq(wordSet.userId, userId),
        eq(wordSet.id, wordSetId),
        eq(wordSetItem.id, itemId),
      ),
    )
    .limit(1);
  if (!row) return null;
  const { item } = row;
  return {
    ...noteContent(item),
    id: item.id,
    contentRevision: item.contentRevision,
    allowIncomplete: item.sourceNoteKey !== null,
  };
}

export async function updateWordSetItem(
  set: Pick<typeof wordSet.$inferSelect, "id" | "userId">,
  itemId: string,
  contentRevision: number,
  note: VocabularyNote,
) {
  const values = VocabularyNoteSchema.parse(note);
  const fields = Object.keys(values) as (keyof VocabularyNote)[];
  const assignments = sql.join(
    fields.map((field) => {
      const column = wordSetItem[field];
      return sql`${sql.identifier(column.name)} = ${sql.param(values[field], column)}`;
    }),
    sql`, `,
  );
  const changes = sql.join(
    fields.map((field) => {
      const column = wordSetItem[field];
      return sql`CASE WHEN ${column} IS DISTINCT FROM ${sql.param(values[field], column)}
      THEN ${JSON.stringify({ [field]: { origin: "edited" } })}::jsonb ELSE '{}'::jsonb END`;
    }),
    sql` || `,
  );
  const result = await getDb().execute<SavedNote>(sql`WITH written AS (
    UPDATE word_set_item SET ${assignments}, content_revision = content_revision + 1,
      field_origins = field_origins || ${changes}, updated_at = now()
    WHERE id = ${itemId} AND word_set_id = ${set.id} AND content_revision = ${contentRevision}
      AND EXISTS (SELECT 1 FROM word_set WHERE id = ${set.id} AND user_id = ${set.userId})
    RETURNING *
  ), cards AS (${insertStudyCards("written")})
  SELECT ${savedColumns} FROM written`);
  return result.rows[0] ?? null;
}

export async function deleteWordSetItem(wordSetId: string, itemId: string) {
  const db = getDb();
  const [item] = await db
    .delete(wordSetItem)
    .where(
      and(eq(wordSetItem.id, itemId), eq(wordSetItem.wordSetId, wordSetId)),
    )
    .returning({ id: wordSetItem.id });

  return item ?? null;
}

export class MoveWordSetItemError extends MessageError {
  constructor(
    key: ErrorMessageKey,
    public status: 400 | 404 | 409,
    values?: MessageValues,
  ) {
    super(key, values);
  }
}

export async function moveWordSetItem(input: {
  userId: string;
  sourceWordSetId: string;
  destinationWordSetId: string;
  itemId: string;
}) {
  const { userId, sourceWordSetId, destinationWordSetId, itemId } = input;
  if (sourceWordSetId === destinationWordSetId) {
    throw new MoveWordSetItemError("errors.chooseAnotherSet", 400);
  }
  const [source, destination] = await Promise.all([
    getWordSet(sourceWordSetId, userId),
    getWordSet(destinationWordSetId, userId),
  ]);
  if (!source || !destination)
    throw new MoveWordSetItemError("errors.wordSetNotFound", 404);
  if (
    source.sourceLang !== destination.sourceLang ||
    source.targetLang !== destination.targetLang
  ) {
    throw new MoveWordSetItemError(
      "errors.chooseASetWithTheSameSourceAndTargetLanguages",
      400,
    );
  }

  const db = getDb();
  try {
    // The moved note keeps its import identity/baseline, but an undo of the
    // original import must no longer delete a word the user has relocated.
    await db.batch([
      // A stable lock order also serializes appends from concurrent moves.
      db.execute(sql`SELECT id FROM word_set WHERE user_id = ${userId}
        AND id IN (${sourceWordSetId}, ${destinationWordSetId}) ORDER BY id FOR UPDATE`),
      db.execute(sql`WITH moved AS (
        UPDATE word_set_item AS item SET
          word_set_id = ${destinationWordSetId},
          position = (SELECT coalesce(max(position), -1) + 1 FROM word_set_item WHERE word_set_id = ${destinationWordSetId}),
          import_job_id = NULL,
          updated_at = now()
        FROM word_set AS source, word_set AS destination
        WHERE item.id = ${itemId} AND item.word_set_id = ${sourceWordSetId}
          AND source.id = item.word_set_id AND source.user_id = ${userId}
          AND destination.id = ${destinationWordSetId} AND destination.user_id = ${userId}
          AND source.source_lang = destination.source_lang AND source.target_lang = destination.target_lang
        RETURNING item.id
      ) UPDATE word_set SET updated_at = now()
        WHERE id IN (${sourceWordSetId}, ${destinationWordSetId}) AND user_id = ${userId}
          AND EXISTS (SELECT 1 FROM moved)`),
    ]);
  } catch (error) {
    let cause: unknown = error;
    while (cause && typeof cause === "object") {
      if ("code" in cause && cause.code === "23505") {
        throw new MoveWordSetItemError(
          "errors.thisSetAlreadyContainsThisImportedWordChooseAnotherSet",
          409,
        );
      }
      cause = "cause" in cause ? cause.cause : null;
    }
    throw error;
  }

  const item = await getWordSetItem(itemId);
  // A retry after a lost response succeeds without appending or copying again.
  if (item?.wordSetId === destinationWordSetId)
    return { id: item.id, wordSetId: destinationWordSetId };
  throw new MoveWordSetItemError(
    "errors.thisWordIsNoLongerInTheSourceSetRefreshAnd",
    409,
  );
}

export async function updateLastExportedAt(wordSetId: string) {
  const db = getDb();
  await db
    .update(wordSet)
    .set({ lastExportedAt: new Date(), updatedAt: new Date() })
    .where(eq(wordSet.id, wordSetId));
}

export async function getWordSetItemCount(wordSetId: string): Promise<number> {
  const db = getDb();
  const items = await db
    .select({ id: wordSetItem.id })
    .from(wordSetItem)
    .where(eq(wordSetItem.wordSetId, wordSetId));

  return items.length;
}

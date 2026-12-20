import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  addItemsToWordSet,
  deleteWordSetItem,
  getWordSet,
  getWordSetItems,
  getEditableWordSetItem,
  updateWordSetItem,
} from "@/db/wordSetRepo";
import { getTranslationsByIds } from "@/db/translationRepo";
import { getWordSetItemReviewStats } from "@/db/reviewStatsRepo";
import { requestTimeZone } from "@/lib/review/timeZone";
import { noteFromTranslation } from "@/app/utils/cardDraft";
import { TranslationResponseSchema } from "@/app/utils/translationSchema";
import { generateAnkiGuid } from "@/lib/anki/guidGenerator";
import { z } from "zod";

import {
  VocabularyNoteSchema,
  NewVocabularyNoteSchema,
} from "@/lib/vocabulary/note";
import {
  getLanguageCode,
  isSourceLanguage,
  isTargetLanguage,
} from "@/components/ui/Languages";

type LanguagePair = { sourceLang: string; targetLang: string };
function code(value: string) {
  return isSourceLanguage(value) || isTargetLanguage(value)
    ? getLanguageCode(value)
    : value.toLowerCase();
}
function sameLanguages(a: LanguagePair, b: LanguagePair) {
  return (
    code(a.sourceLang) === code(b.sourceLang) &&
    code(a.targetLang) === code(b.targetLang)
  );
}
// Use a message that already exists in clients open during the migration.
function refreshRequired() {
  return NextResponse.json(
    { errorCode: "errors.thisWordChangedRefreshBeforeSaving" },
    { status: 400 },
  );
}

const AddItemsSchema = z.object({
  translationHistoryIds: z.array(z.string().uuid()),
});
const UpdateItemSchema = VocabularyNoteSchema.safeExtend({
  contentRevision: z.int().nonnegative(),
});

const DeleteItemSchema = z.object({
  itemId: z.string().uuid(),
});

// GET /api/word-sets/[id]/items - List items in word set
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;

    // Verify ownership
    const wordSet = await getWordSet(id, session.user.id);
    if (!wordSet) {
      return NextResponse.json(
        { errorCode: "wordSetManager.wordSetNotFound" },
        { status: 404 },
      );
    }

    const [items, reviewStats] = await Promise.all([
      getWordSetItems(id),
      getWordSetItemReviewStats({
        userId: session.user.id,
        wordSetId: id,
        timeZone: requestTimeZone(request),
      }),
    ]);
    const statsByItemId = new Map(
      reviewStats.map((stats) => [stats.wordSetItemId, stats]),
    );
    return NextResponse.json({
      items: items.map((item) => ({
        ...item,
        review: statsByItemId.get(item.id) ?? {
          wordSetItemId: item.id,
          cardCount: 0,
          dueCount: 0,
          state: 0,
          dueAt: null,
          reps: 0,
          lapses: 0,
          lastReviewAt: null,
        },
      })),
    });
  } catch (error) {
    console.error("Error fetching word set items:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToFetchItems" },
      { status: 500 },
    );
  }
}

// POST /api/word-sets/[id]/items - Add items to word set
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;

    // Verify ownership
    const wordSet = await getWordSet(id, session.user.id);
    if (!wordSet) {
      return NextResponse.json(
        { errorCode: "wordSetManager.wordSetNotFound" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const wrongLanguages = () =>
      NextResponse.json(
        { errorCode: "errors.chooseASetWithTheSameLanguagesAsThisTranslation" },
        { status: 400 },
      );
    if (body && typeof body === "object" && "card" in body) {
      if (
        body.card &&
        typeof body.card === "object" &&
        !("contentKind" in body.card)
      )
        return refreshRequired();
      const input = z
        .object({
          card: NewVocabularyNoteSchema,
          sourceLang: z.string(),
          targetLang: z.string(),
        })
        .parse(body);
      if (!sameLanguages(wordSet, input)) return wrongLanguages();
      const [saved] = await addItemsToWordSet(wordSet, [
        {
          note: input.card,
          ankiNoteGuid: generateAnkiGuid(id, crypto.randomUUID()),
        },
      ]);
      if (!saved)
        return NextResponse.json(
          { errorCode: "errors.wordSetNotFound" },
          { status: 404 },
        );
      const { inserted, ...item } = saved;
      return NextResponse.json({
        success: true,
        count: inserted ? 1 : 0,
        skippedCount: inserted ? 0 : 1,
        itemId: item.id,
        item,
      });
    }
    const { translationHistoryIds } = AddItemsSchema.parse(body);
    const translations = await getTranslationsByIds(
      translationHistoryIds,
      session.user.id,
    );
    if (
      !translations.length ||
      translations.length !== new Set(translationHistoryIds).size
    ) {
      return NextResponse.json(
        { errorCode: "errors.noValidTranslationsFound" },
        { status: 400 },
      );
    }
    if (!translations.every((t) => sameLanguages(wordSet, t)))
      return wrongLanguages();
    const saved = await addItemsToWordSet(
      wordSet,
      translations.map((t) => ({
        note: noteFromTranslation(
          TranslationResponseSchema.parse(t.responseJson),
        ),
        sourceTranslationId: t.id,
        ankiNoteGuid: generateAnkiGuid(id, t.id),
      })),
    );
    const count = saved.filter((item) => item.inserted).length;
    return NextResponse.json({
      success: true,
      count,
      skippedCount: translations.length - count,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { errorCode: "errors.invalidInput", details: error.message },
        { status: 400 },
      );
    }
    console.error("Error adding items to word set:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToAddItems" },
      { status: 500 },
    );
  }
}

// PATCH /api/word-sets/[id]/items - Update item
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;

    // Verify ownership
    const wordSet = await getWordSet(id, session.user.id);
    if (!wordSet) {
      return NextResponse.json(
        { errorCode: "wordSetManager.wordSetNotFound" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const { itemId, ...updates } = body;

    if (!z.uuid().safeParse(itemId).success) {
      return NextResponse.json(
        { errorCode: "errors.itemidIsRequired" },
        { status: 400 },
      );
    }

    if (!("contentKind" in updates) || !("contentRevision" in updates))
      return refreshRequired();
    const { contentRevision, ...validated } = UpdateItemSchema.parse(updates);
    const existingItem = await getEditableWordSetItem(
      session.user.id,
      id,
      itemId,
    );
    if (!existingItem)
      return NextResponse.json(
        { errorCode: "errors.itemNotFound" },
        { status: 404 },
      );
    if (
      !existingItem.allowIncomplete &&
      (!validated.original.trim() || !validated.translation.trim())
    )
      return NextResponse.json(
        { errorCode: "errors.sourceWordAndTranslationAreRequired" },
        { status: 400 },
      );

    const updatedItem = await updateWordSetItem(
      wordSet,
      itemId,
      contentRevision,
      validated,
    );

    if (!updatedItem) {
      return NextResponse.json(
        { errorCode: "errors.cardEditConflict" },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true, item: updatedItem });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { errorCode: "errors.invalidInput", details: error.message },
        { status: 400 },
      );
    }
    console.error("Error updating item:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToUpdateItem" },
      { status: 500 },
    );
  }
}

// DELETE /api/word-sets/[id]/items - Delete item
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json(
      { errorCode: "errors.unauthorized" },
      { status: 401 },
    );
  }

  try {
    const { id } = await params;

    // Verify ownership
    const wordSet = await getWordSet(id, session.user.id);
    if (!wordSet) {
      return NextResponse.json(
        { errorCode: "wordSetManager.wordSetNotFound" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const { itemId } = DeleteItemSchema.parse(body);

    const deletedItem = await deleteWordSetItem(id, itemId);

    if (!deletedItem) {
      return NextResponse.json(
        { errorCode: "errors.itemNotFound" },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { errorCode: "errors.invalidInput", details: error.message },
        { status: 400 },
      );
    }
    console.error("Error deleting item:", error);
    return NextResponse.json(
      { errorCode: "errors.failedToDeleteItem" },
      { status: 500 },
    );
  }
}

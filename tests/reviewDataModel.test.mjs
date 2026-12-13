import { createPostgresFixture } from "./helpers/postgres.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  FsrsCardState,
  isReviewMode,
  ReviewMode,
  ReviewRating,
  ReviewRatingSchema,
} from "../src/lib/review/model.ts";
import { STUDY_CARD_TEMPLATE_KEYS } from "../src/lib/review/templates.ts";

test("review mode defaults can distinguish simple and full controls", () => {
  assert.deepEqual(ReviewMode, { Simple: "simple", Full: "full" });
  assert.equal(isReviewMode("simple"), true);
  assert.equal(isReviewMode("full"), true);
  assert.equal(isReviewMode("other"), false);
});

test("the review-mode migration defaults existing users to simple controls", () => {
  const migration = readFileSync(
    new URL("../migrations/0006_review_mode_preference.sql", import.meta.url),
    "utf8",
  );

  assert.match(migration, /"review_mode" text DEFAULT 'simple' NOT NULL/);
  assert.match(migration, /CHECK \("review_mode" IN \('simple', 'full'\)\)/);
});

test("review ratings and persisted states match the FSRS numeric contract", () => {
  assert.deepEqual(ReviewRating, { Again: 1, Hard: 2, Good: 3, Easy: 4 });
  assert.deepEqual(FsrsCardState, {
    New: 0,
    Learning: 1,
    Review: 2,
    Relearning: 3,
  });
  assert.equal(ReviewRatingSchema.safeParse(1).success, true);
  assert.equal(ReviewRatingSchema.safeParse(4).success, true);
  assert.equal(ReviewRatingSchema.safeParse(0).success, false);
  assert.equal(ReviewRatingSchema.safeParse(5).success, false);
});

test("the review migration backfills stable native card identities", () => {
  const migration = readFileSync(
    new URL("../migrations/0005_native_review_foundation.sql", import.meta.url),
    "utf8",
  );

  assert.match(migration, /CREATE TABLE "study_card"/);
  assert.match(migration, /CREATE TABLE "review_event"/);
  assert.match(migration, /CREATE TABLE "fsrs_card_state"/);
  assert.match(
    migration,
    /SELECT "id", 'recognition', "created_at" FROM "word_set_item"/,
  );
});

test("structured saves deduplicate in the owned set, preserve selection and reuse exercise identities", async (t) => {
  const fixture = await createPostgresFixture();
  t.after(() => fixture.close());
  const { client, load } = fixture;
  const repo = load("@/db/wordSetRepo");
  const userId = (
    await client.query(
      "INSERT INTO app_user(provider,provider_user_id) VALUES ('test','user') RETURNING id",
    )
  ).rows[0].id;
  const set = await repo.createWordSet({
    userId,
    name: "Finnish",
    sourceLang: "fi",
    targetLang: "en",
  });
  const note = {
    contentKind: "sentence",
    original: "Minä olen.",
    translation: "I am.",
    wordDetails: { forms: [{ value: "olen" }] },
    examplePairs: [
      {
        sample: "Minä olen täällä.",
        translation: "I'm here.",
        colloquial: "Mä oon täällä.",
      },
    ],
    studyExampleIndex: 0,
    tags: "",
    comments: "",
  };
  const entry = (note) => ({ note, ankiNoteGuid: crypto.randomUUID() });
  const save = async (note) =>
    (await repo.addItemsToWordSet(set, [entry(note)]))[0];
  const cards = async (id) =>
    (
      await client.query(
        "SELECT id, template_key FROM study_card WHERE word_set_item_id=$1 ORDER BY template_key",
        [id],
      )
    ).rows;
  assert.deepEqual(
    await repo.addItemsToWordSet({ ...set, userId: crypto.randomUUID() }, [
      entry(note),
    ]),
    [],
  );
  const first = await save(note);
  assert.equal(first.contentRevision, 0);
  assert.equal(first.inserted, true);
  const original = await cards(first.id);
  assert.deepEqual(
    original.map((c) => c.template_key),
    ["production", "recognition"],
  );
  const duplicate = await save({ ...note, studyExampleIndex: null });
  assert.deepEqual(duplicate, { ...first, inserted: false });
  await client.query("UPDATE word_set_item SET position=12 WHERE id=$1", [
    first.id,
  ]);
  const changed = await save({
    ...note,
    examplePairs: [{ ...note.examplePairs[0], colloquial: "Mä oon tääl." }],
  });
  assert.notEqual(changed.id, first.id);
  const sourceTranslationId = crypto.randomUUID();
  const bulk = [{ ...entry(note), sourceTranslationId }];
  await repo.addItemsToWordSet(set, bulk);
  assert.equal((await repo.addItemsToWordSet(set, bulk))[0].inserted, false);
  assert.deepEqual(
    (await repo.getWordSetItems(set.id)).map((i) => i.position),
    [12, 13, 14],
  );
  const word = { ...note, contentKind: "word", studyExampleIndex: null };
  const saved = await repo.updateWordSetItem(set, first.id, 0, word);
  assert.equal(saved.contentRevision, 1);
  assert.equal(saved.studyExampleIndex, null);
  assert.equal(await repo.updateWordSetItem(set, first.id, 0, note), null);
  const all = await cards(first.id);
  assert.equal(all.length, 5);
  assert.deepEqual(
    all.filter((c) => original.some((o) => o.id === c.id)),
    original,
  );
  await repo.updateWordSetItem(set, first.id, 1, note);
  assert.deepEqual(await cards(first.id), all);
});

test("the multi-exercise backfill preserves existing identities and schedules", () => {
  const migration = readFileSync(
    new URL(
      "../migrations/0008_multi_exercise_study_cards.sql",
      import.meta.url,
    ),
    "utf8",
  );
  for (const key of STUDY_CARD_TEMPLATE_KEYS) {
    assert(migration.includes(`('${key}')`));
  }
  assert.match(migration, /ON CONFLICT .* DO NOTHING/);
  assert.doesNotMatch(
    migration,
    /DELETE |UPDATE |fsrs_card_state|review_event/,
  );
});

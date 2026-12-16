import assert from "node:assert/strict";
import test from "node:test";
import { migrate } from "../migrations/0019_split_study_examples/migrate.mjs";
import { createPostgresFixture } from "./helpers/postgres.mjs";

test("0019 restores matching lists in place, skips ambiguous notes and can run twice", async (t) => {
  const { client, close } = await createPostgresFixture();
  t.after(close);
  await client.exec(`
    INSERT INTO app_user (provider, provider_user_id) VALUES ('test', 'user');
    INSERT INTO word_set (user_id, name, source_lang, target_lang)
      SELECT id, 'English', 'en', 'ru' FROM app_user;
  `);
  const sample = "They botched the repairs.; Don't botch this opportunity.";
  const translation =
    "Они напортачили с ремонтом.; Не испорти эту возможность.";
  const first = {
    sample: "They botched the repairs.",
    translation: "Они напортачили с ремонтом.",
  };
  const second = {
    sample: "Don't botch this opportunity.",
    translation: "Не испорти эту возможность.",
  };
  const notes = [
    ["botch", "word", sample, translation],
    ["quoted phrase", "phrase", "„Wait!“; Why?; Go.", "«Стой!»; Почему?; Иди."],
    ["unequal counts", "word", sample, first.translation],
    [
      "internal semicolon",
      "word",
      "I tried; it broke.",
      "Я попытался; оно сломалось.",
    ],
    ["missing translation", "word", sample, first.translation + "; "],
    [
      "possible variants",
      "phrase",
      sample,
      first.translation + "; " + first.translation,
    ],
    ["sentence", "sentence", sample, translation],
    ["already structured", "word", sample, translation, [first, second]],
  ];
  for (const [
    position,
    [name, kind, source, target, pairs],
  ] of notes.entries()) {
    await client.query(
      `
      INSERT INTO word_set_item (word_set_id, original, translation, anki_note_guid, position,
        content_kind, word_details, sample, sample_translation, example_pairs, content_revision)
      SELECT id, $1, '', $1, $2, $3, '{"forms":[]}', $4, $5, $6, 3 FROM word_set`,
      [
        name,
        position,
        kind,
        source,
        target,
        JSON.stringify(pairs ?? [{ sample: source, translation: target }]),
      ],
    );
  }
  await client.exec(`
    INSERT INTO study_card (word_set_item_id, template_key)
      SELECT id, 'example' FROM word_set_item WHERE original = 'botch';
    INSERT INTO review_event (user_id, study_card_id, rating, reviewed_at)
      SELECT u.id, c.id, 3, now() FROM app_user u CROSS JOIN study_card c;
    INSERT INTO fsrs_card_state (user_id, study_card_id, due_at, reps, scheduler_version, last_review_event_id)
      SELECT user_id, study_card_id, now(), 5, 'test', id FROM review_event;
  `);
  const rows = async (sql) => (await client.query(sql)).rows;
  const items = () => rows("SELECT * FROM word_set_item ORDER BY position");
  const progress = () =>
    rows(`SELECT to_jsonb(c) AS card, to_jsonb(e) AS review, to_jsonb(s) AS schedule
    FROM study_card c JOIN review_event e ON e.study_card_id = c.id
    JOIN fsrs_card_state s ON s.study_card_id = c.id`);
  const before = await items();
  const schedule = await progress();
  const expected = {
    cards: 2,
    pairs: 5,
    skipped: before
      .slice(2, 6)
      .map((row) => row.id)
      .sort(),
  };
  assert.deepEqual(await migrate(client), { mode: "preview", ...expected });
  assert.deepEqual(await items(), before);
  assert.deepEqual(await migrate(client, { apply: true }), {
    mode: "apply",
    ...expected,
  });
  const after = await items();
  assert.deepEqual(after[0], {
    ...before[0],
    example_pairs: [first, second],
    study_example_index: 0,
    content_revision: 4,
    updated_at: after[0].updated_at,
  });
  assert.deepEqual(
    after[1].example_pairs.map((pair) => pair.sample),
    ["„Wait!“", "Why?", "Go."],
  );
  assert.equal(after[1].study_example_index, 0);
  assert.deepEqual(after.slice(2), before.slice(2));
  assert.equal((await migrate(client, { apply: true })).cards, 0);
  assert.deepEqual(await items(), after);
  assert.deepEqual(await progress(), schedule);
});

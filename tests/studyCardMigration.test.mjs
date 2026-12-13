import assert from "node:assert/strict";
import test from "node:test";
import { prepareConversion } from "../migrations/0018_study_card_content/convert.mjs";
import { TranslationResponseSchema } from "../src/app/utils/translationSchema.ts";
import { migrate } from "../migrations/0018_study_card_content/migrate.mjs";
import { createPostgresFixture } from "./helpers/postgres.mjs";

const response = {
  original: "olla",
  translation: "to be",
  type: "verb",
  details: {
    verb_forms: {
      infinitive: "olla",
      third_person: "on",
      preterite: "oli",
      perfect: "on ollut",
    },
    comments: "Usage guidance",
    idioms: [{ sample: "olla oikeassa", sample_translation: "to be right" }],
  },
  example_usage: [
    {
      sample: "Minä olen kotona.",
      language_variant: "standard",
      sample_translation: "I'm home.",
    },
    {
      sample: "Mä oon kotona.",
      language_variant: "colloquial",
      sample_translation: "I'm home.",
    },
    { sample: "On kylmä.", sample_translation: "It's cold." },
  ],
};
const history = {
  id: "history",
  user_id: "owner",
  source_lang: "Finnish",
  target_lang: "English",
  response_json: response,
};
const fields = {
  original: "olla",
  translation: "to be",
  tags: "verb",
  wordForms: "olla * on * oli * on ollut",
  sample: "Minä olen kotona.; Mä oon kotona.; On kylmä.",
  sampleTranslation: "I'm home.; I'm home.; It's cold.",
  comments: "Usage guidance | olla oikeassa — to be right",
  examplePairs: [],
};
const item = {
  ...fields,
  id: "item",
  user_id: "owner",
  source_lang: "fi",
  target_lang: "en",
};

async function database(t) {
  const fixture = await createPostgresFixture({}, { beforeStudyContent: true });
  t.after(() => fixture.close());
  return fixture.client;
}

async function seed(client) {
  await client.exec(`
    INSERT INTO app_user (provider, provider_user_id) VALUES ('test', 'user');
    INSERT INTO word_set (user_id, name, source_lang, target_lang)
      SELECT id, 'Finnish', 'fi', 'en' FROM app_user;
  `);
  const sentence = {
    original: "On kylmä.",
    translation: "It's cold.",
    type: "sentence",
    details: {},
    example_usage: null,
  };
  await client.query(
    `
    INSERT INTO translation_history (user_id, source_lang, target_lang, input_text, response_json)
    SELECT id, 'Finnish', 'English', 'olla', $1::jsonb FROM app_user
    UNION ALL SELECT id, 'fi', 'en', 'On kylmä.', $2::jsonb FROM app_user`,
    [JSON.stringify(response), JSON.stringify(sentence)],
  );
  await client.query(
    `
    INSERT INTO word_set_item (word_set_id, anki_note_guid, original, translation,
        word_forms, sample, sample_translation, comments, tags, position, source_translation_id)
      SELECT s.id, 'word', 'olla', 'to be', $1, $2, $3, $4, 'verb', 0, h.id
      FROM word_set s JOIN translation_history h ON h.input_text = 'olla'`,
    [
      fields.wordForms,
      fields.sample,
      fields.sampleTranslation,
      fields.comments,
    ],
  );
  await client.exec(`
    INSERT INTO word_set_item (word_set_id, anki_note_guid, original, translation, position, source_translation_id)
      SELECT s.id, 'sentence', h.input_text, h.response_json->>'translation', 1, h.id
      FROM word_set s JOIN translation_history h ON h.input_text = 'On kylmä.';
    INSERT INTO word_set_item (word_set_id, anki_note_guid, original, translation, position,
        sample, sample_translation, word_forms, comments, content_revision, field_origins)
      SELECT id, 'edited', 'Edited', 'Kept', 2, 'A; B', 'C; D', 'Handwritten', 'Personal | notes',
        3, '{"comments":{"origin":"edited"}}' FROM word_set;
    INSERT INTO word_set_item (word_set_id, anki_note_guid, original, translation, position,
        example_pairs, source_note_key)
      SELECT id, 'partial', 'Incomplete', '', 3, '[{"sample":"","translation":"Some context"}]', 'import'
      FROM word_set;
    INSERT INTO study_card (word_set_item_id, template_key, is_suspended)
      SELECT id, 'example', true FROM word_set_item WHERE anki_note_guid = 'sentence';
    INSERT INTO review_event (user_id, study_card_id, rating, reviewed_at)
      SELECT u.id, c.id, 3, now() FROM app_user u CROSS JOIN study_card c;
    INSERT INTO fsrs_card_state (user_id, study_card_id, due_at, reps, scheduler_version, last_review_event_id)
      SELECT user_id, study_card_id, now(), 5, 'test', id FROM review_event;
    INSERT INTO anki_import_job (user_id, request_key, request_hash, file_name, file_size, file_sha256,
      name, source_lang, target_lang, mapping, package_metadata)
      SELECT id, gen_random_uuid(), 'hash', 'example', 1, 'hash', 'Import', 'fi', 'en', '{}', '{}' FROM app_user;
  `);
  await client.query(
    `
    INSERT INTO import_source_note (job_id, source_note_id, source_note_key, source_guid, model_id,
      raw_note, mapped_content, position)
      SELECT id, 'source', 'key', 'guid', 'model', '{"untouched":true}', $1, 0 FROM anki_import_job`,
    [
      JSON.stringify({
        ...fields,
        translation: "",
        wordForms: "",
        sample: "",
        sampleTranslation: "",
        examplePairs: [{ sample: "Unpaired", translation: "" }],
        needsAttention: ["translation"],
      }),
    ],
  );
}

test("preview is read-only and migration preserves note identities and scheduling even for disabled exercises", async (t) => {
  const client = await database(t);
  await seed(client);
  const rows = async (sql) => (await client.query(sql)).rows;
  const snapshot = async () => ({
    items:
      await rows(`SELECT id, anki_note_guid, position, original, translation, tags, content_revision,
      field_origins, created_at, updated_at, source_translation_id FROM word_set_item ORDER BY position`),
    history: await rows(
      "SELECT id, input_text, created_at FROM translation_history ORDER BY id",
    ),
    progress:
      await rows(`SELECT to_jsonb(c) AS card, to_jsonb(e) AS review, to_jsonb(s) AS schedule
      FROM study_card c JOIN review_event e ON e.study_card_id = c.id
      JOIN fsrs_card_state s ON s.study_card_id = c.id`),
  });
  const before = await snapshot();
  const preview = await migrate(client);
  assert.equal(preview.applied, false);
  assert.deepEqual(preview.counts, { history: 2, items: 4, pending: 1 });
  assert.deepEqual(preview.ambiguousExamples, [before.items[2].id]);
  assert.ok(preview.uncertainKinds.includes(before.items[3].id));
  assert.equal(
    (await rows("SELECT sample FROM word_set_item WHERE position = 0"))[0]
      .sample,
    fields.sample,
  );
  assert.deepEqual(await snapshot(), before);
  const result = await migrate(client, { apply: true });
  assert.deepEqual(result.invalid, []);
  assert.equal(result.addedExercises, 17);
  assert.deepEqual(await snapshot(), before);
  const [word, sentence, edited, partial] = await rows(
    "SELECT * FROM word_set_item ORDER BY position",
  );
  assert.equal(word.example_pairs[0].colloquial, "Mä oon kotona.");
  assert.equal(word.study_example_index, 0);
  assert.equal(word.comments, "");
  const [converted] = await rows(
    "SELECT response_json FROM translation_history WHERE input_text = 'olla'",
  );
  assert.deepEqual(
    TranslationResponseSchema.parse(converted.response_json).example_usage,
    word.example_pairs,
  );
  assert.equal(sentence.content_kind, "sentence");
  assert.equal(sentence.study_example_index, null);
  assert.deepEqual(
    (
      await rows(`SELECT template_key FROM study_card c JOIN word_set_item i
    ON i.id = c.word_set_item_id WHERE i.position = 1 ORDER BY template_key`)
    ).map((r) => r.template_key),
    ["example", "production", "recognition"],
  );
  assert.equal(edited.comments, "Personal | notes");
  assert.deepEqual(edited.word_details.forms, [{ value: "Handwritten" }]);
  assert.deepEqual(edited.example_pairs, [
    { sample: "A; B", translation: "C; D" },
  ]);
  assert.equal(edited.study_example_index, null);
  assert.deepEqual(partial.example_pairs, [
    { sample: "", translation: "Some context" },
  ]);
  const [pending] = await rows(
    "SELECT raw_note, mapped_content FROM import_source_note",
  );
  assert.deepEqual(pending.raw_note, { untouched: true });
  assert.deepEqual(pending.mapped_content.needsAttention, ["translation"]);
  assert.deepEqual(pending.mapped_content.examplePairs, [
    { sample: "Unpaired", translation: "" },
  ]);
  assert.equal(pending.mapped_content.studyExampleIndex, null);
  assert.equal("sample" in pending.mapped_content, false);
});

test("invalid inputs block conversion and a late DDL failure rolls back content and identities", async (t) => {
  const client = await database(t);
  await seed(client);
  await client.exec(
    "UPDATE word_set_item SET example_pairs = '[{}]' WHERE position = 0",
  );
  const preview = await migrate(client);
  assert.equal(preview.invalid[0].table, "word_set_item");
  assert.deepEqual(await migrate(client, { apply: true }), preview);
  await client.exec(`
    UPDATE word_set_item SET example_pairs = '[]' WHERE position = 0;
    CREATE VIEW old_view AS SELECT sample FROM word_set_item;
  `);
  await assert.rejects(migrate(client, { apply: true }), { code: "2BP01" });
  const {
    rows: [original],
  } = await client.query(`
    SELECT i.*, h.response_json, (SELECT count(*)::int FROM study_card) AS cards
    FROM word_set_item i JOIN translation_history h ON h.id = i.source_translation_id WHERE i.position = 0`);
  assert.equal("word_details" in original, false);
  assert.equal(original.comments, fields.comments);
  assert.equal(original.cards, 1);
  assert.deepEqual(original.response_json, response);
});

test("fresh database retires flat columns and rejects invalid stored selections", async (t) => {
  const client = await database(t);
  assert.equal((await migrate(client, { apply: true })).addedExercises, 0);
  const { rows } =
    await client.query(`SELECT * FROM information_schema.columns WHERE
    table_name = 'word_set_item' AND column_name IN ('word_forms','sample','sample_translation')`);
  assert.equal(rows.length, 0);
  await client.exec(`
    INSERT INTO app_user (provider, provider_user_id) VALUES ('test', 'user');
    INSERT INTO word_set (user_id, name, source_lang, target_lang)
      SELECT id, 'Finnish', 'fi', 'en' FROM app_user;
    INSERT INTO word_set_item (word_set_id, anki_note_guid, original, translation, position,
        content_kind, word_details, example_pairs, study_example_index)
      SELECT id, 'guid', 'olla', 'be', 0, 'word', '{"forms":[]}',
        '[{"sample":"On.","translation":"It is."},{"sample":" ","translation":"Unpaired"}]', 0 FROM word_set;
  `);
  // The app decides which kinds use examples and whether text is complete.
  await client.query(
    "UPDATE word_set_item SET content_kind='sentence', study_example_index=1",
  );
  for (const change of ["study_example_index=-1", "study_example_index=2"]) {
    await assert.rejects(client.query(`UPDATE word_set_item SET ${change}`), {
      constraint: "word_set_item_study_example_index_check",
    });
  }
});

test("history recovers labeled and unlabeled Finnish examples and list verb forms", () => {
  const labeled = {
    ...item,
    id: "bulk",
    source_translation_id: history.id,
    sample:
      "Standard: Minä olen kotona.; Common colloquial: Mä oon kotona.; On kylmä.",
  };
  const { histories, notes, report } = prepareConversion({
    history: [history],
    items: [item, labeled],
    pending: [],
  });
  assert.deepEqual(report.invalid, []);
  assert.deepEqual(report.ambiguousExamples, []);
  assert.deepEqual(notes[0].value, notes[1].value);
  const saved = notes[0].value;
  assert.deepEqual(saved.examplePairs, [
    {
      sample: "Minä olen kotona.",
      colloquial: "Mä oon kotona.",
      translation: "I'm home.",
    },
    { sample: "On kylmä.", translation: "It's cold." },
  ]);
  assert.equal(saved.studyExampleIndex, 0);
  assert.equal(saved.comments, "");
  assert.equal(saved.wordDetails.usage, "Usage guidance");
  assert.deepEqual(saved.wordDetails.idioms, [
    { sample: "olla oikeassa", translation: "to be right" },
  ]);
  assert.deepEqual(histories[0].value.example_usage, saved.examplePairs);
  assert.deepEqual(histories[0].value.details.verb_forms, [
    "olla",
    "on",
    "oli",
    "on ollut",
  ]);
});

test("unrelated histories, nonunique matches and unknown examples stay unselected and verbatim", () => {
  const foreign = { ...history, user_id: "other" };
  for (const [entries, saved] of [
    [[foreign], item],
    [[history, { ...history, id: "duplicate" }], item],
    [
      [foreign, { ...history, id: "other" }],
      { ...item, source_translation_id: history.id },
    ],
    [
      [{ ...history, target_lang: "ru" }],
      { ...item, source_translation_id: history.id },
    ],
  ]) {
    const { notes, report } = prepareConversion({
      history: entries,
      items: [saved],
      pending: [],
    });
    const note = notes[0].value;
    assert.equal(note.comments, item.comments);
    assert.deepEqual(note.wordDetails.forms, [{ value: item.wordForms }]);
    assert.deepEqual(note.examplePairs, [
      { sample: item.sample, translation: item.sampleTranslation },
    ]);
    assert.equal(note.studyExampleIndex, null);
    assert.deepEqual(report.ambiguousExamples, [item.id]);
    assert.deepEqual(report.uncertainKinds, [item.id]);
  }
});

test("explicit pairs retain selection, punctuation and unmatched translations", () => {
  const examplePairs = [
    { sample: "First", translation: "One" },
    { sample: "Second; actually one sentence.", translation: "Two" },
    { sample: "", translation: "Three" },
  ];
  const edited = {
    ...item,
    examplePairs,
    sample: examplePairs[1].sample,
    sampleTranslation: "Two",
    comments: "My notes",
    wordForms: "My forms",
    source_translation_id: history.id,
  };
  const { notes } = prepareConversion({
    history: [history],
    items: [edited],
    pending: [],
  });
  const note = notes[0].value;
  assert.deepEqual(note.examplePairs, examplePairs);
  assert.equal(note.studyExampleIndex, 1);
  assert.equal(note.comments, edited.comments);
  assert.deepEqual(note.wordDetails.forms, [{ value: edited.wordForms }]);
});

test("a Finnish label alone does not join examples with different translations", () => {
  const example_usage = response.example_usage.map((e, i) =>
    i === 1 ? { ...e, sample_translation: "Another translation" } : e,
  );
  const { histories } = prepareConversion({
    history: [{ ...history, response_json: { ...response, example_usage } }],
    items: [],
    pending: [],
  });
  assert.deepEqual(
    histories[0].value.example_usage,
    example_usage.map((e) => ({
      sample: e.sample,
      translation: e.sample_translation,
    })),
  );
});

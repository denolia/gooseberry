import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { STUDY_CARD_TEMPLATES } from "../../src/lib/review/templates.ts";
import { prepareConversion } from "./convert.mjs";

const sql = (name) => readFileSync(new URL(name, import.meta.url), "utf8");

async function readOriginals(client) {
  const { rows: history } = await client.query(`
    SELECT id, user_id, source_lang, target_lang, response_json
    FROM translation_history ORDER BY id`);
  const { rows: items } = await client.query(`
    SELECT i.id, s.user_id, s.source_lang, s.target_lang,
      i.source_translation_id, i.source_note_key, i.original, i.translation,
      i.tags, i.comments, i.word_forms AS "wordForms", i.sample,
      i.sample_translation AS "sampleTranslation", i.example_pairs AS "examplePairs"
    FROM word_set_item i JOIN word_set s ON s.id = i.word_set_id
    ORDER BY i.id`);
  const { rows: pending } = await client.query(`
    SELECT n.id, n.mapped_content
    FROM import_source_note n JOIN anki_import_job j ON j.id = n.job_id
    WHERE j.status = 'receiving' AND NOT n.skipped ORDER BY n.id`);
  return { history, items, pending };
}

async function writeRows(client, updates, statement) {
  for (let i = 0; i < updates.length; i += 250) {
    const batch = updates.slice(i, i + 250);
    const { rows } = await client.query(
      `${statement}
      FROM jsonb_to_recordset($1::jsonb) AS data(id uuid, value jsonb)
      WHERE target.id = data.id RETURNING target.id`,
      [JSON.stringify(batch)],
    );
    if (rows.length !== batch.length)
      throw new Error("Row count changed during conversion");
  }
}

async function applyConversion(client, { notes, histories, imports }) {
  await client.query(sql("1_add_columns.sql"));
  await writeRows(
    client,
    notes,
    `
    UPDATE word_set_item AS target SET
      content_kind = data.value->>'contentKind',
      comments = data.value->>'comments',
      example_pairs = data.value->'examplePairs',
      study_example_index = (data.value->>'studyExampleIndex')::integer,
      word_details = data.value->'wordDetails'`,
  );
  await writeRows(
    client,
    histories,
    "UPDATE translation_history AS target SET response_json = data.value",
  );
  await writeRows(
    client,
    imports,
    "UPDATE import_source_note AS target SET mapped_content = data.value",
  );

  const allowed = STUDY_CARD_TEMPLATES.flatMap(({ key, allowedKinds }) =>
    allowedKinds.map((kind) => ({ kind, key })),
  );
  const { rows } = await client.query(
    `
    WITH added AS (
      INSERT INTO study_card (word_set_item_id, template_key, created_at)
      SELECT i.id, t.key, CASE WHEN t.key = 'recognition' THEN i.created_at ELSE now() END
      FROM word_set_item i JOIN jsonb_to_recordset($1::jsonb) AS t(kind text, key text)
        ON t.kind = i.content_kind
      ON CONFLICT (word_set_item_id, template_key) DO NOTHING
      RETURNING id
    ) SELECT count(*)::int AS count FROM added`,
    [JSON.stringify(allowed)],
  );
  await client.query(sql("2_finish.sql"));
  return rows[0].count;
}

export async function migrate(client, { apply = false } = {}) {
  await client.query(
    apply ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  );
  try {
    if (apply) {
      await client.query(`LOCK TABLE word_set, word_set_item, translation_history,
        import_source_note, anki_import_job, study_card IN SHARE ROW EXCLUSIVE MODE`);
    }
    const conversion = prepareConversion(await readOriginals(client));
    const { report } = conversion;
    if (!apply || report.invalid.length) {
      await client.query("ROLLBACK");
      return { applied: false, ...report };
    }
    const addedExercises = await applyConversion(client, conversion);
    await client.query("COMMIT");
    return { applied: true, addedExercises, ...report };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const mode = process.argv[2];
  const connectionString = process.env.STUDY_MIGRATION_DATABASE_URL;
  if (
    !connectionString ||
    process.argv.length !== 3 ||
    !["--preview", "--apply"].includes(mode)
  ) {
    console.error(
      "Set STUDY_MIGRATION_DATABASE_URL and pass --preview or --apply.",
    );
    process.exitCode = 1;
    return;
  }
  const { Client } = await import("@neondatabase/serverless");
  const client = new Client({ connectionString });
  try {
    await client.connect();
    const report = await migrate(client, { apply: mode === "--apply" });
    console.log(JSON.stringify(report, null, 2));
    if (report.invalid.length) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    // Neon errors may carry private content or connection details.
    console.error(
      "Migration failed.",
      error.code ?? error.name,
      error.constraint ?? "",
    );
    process.exitCode = 1;
  });
}

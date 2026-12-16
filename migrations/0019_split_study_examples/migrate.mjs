import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { Client } from "@neondatabase/serverless";
import { ExamplePairsSchema } from "../../src/lib/vocabulary/note.ts";

// These unpunctuated lists were compared with their translations during preview.
// Match both full original strings so the exception only applies to reviewed text.
const verifiedLists = new Set([
  "2498700b12c9245b91d18d900c964d33ae6d5314e2ea5eae0fcd15dd03dc1f93",
  "367fee5624a339f145a990e1ae70c97ac94335e6bbef8d904daf1bce2d28142d",
  "6153b6d4b68f06381b5293e29e524f48cbf5437b105341a121f6b005f4c00ee3",
  "61acce0dcd33e58fc68e3848739a5c7dc738768b5e145b5f24a231a789b5a689",
  "6bc816fff069914f84c963e837318bd4528749e4093d7935f72f5da942b7567e",
  "820cee288130ff4181a55014e8a410700e970a603f7074a8eab1a544d9f09d61",
  "932345e2647d80b2b59e26b199607ae173afc564a6e7283801740efeb995a340",
  "9bd267ab55babdb376787db9eda84d28e37cd22cb75e97b855cd5d93ad710c0f",
  "9e7ee047b41b681d11cb4dfa1e69dccb857b0e5f84587aa24b0131557fce8d2f",
  "b9a722d28427b4241dcefb7b8ae6107e3da8a1ab83f8cac3f1fb4c5310455947",
]);

function splitExamples(sample, translation) {
  const [sources, targets] = [sample, translation].map((text) =>
    text.split("; ").map((part) => part.trim()),
  );
  if (
    sources.length < 2 ||
    sources.length !== targets.length ||
    // A repeated translation may belong to standard and colloquial variants.
    new Set(targets).size !== targets.length ||
    [...sources, ...targets].some((part) => !part || /[;\r\n]/u.test(part))
  )
    return null;

  const boundaries = [...sources.slice(0, -1), ...targets.slice(0, -1)];
  if (!boundaries.every((part) => /[.!?…]["'»”’“)]*$/u.test(part))) {
    const fingerprint = createHash("sha256")
      .update(JSON.stringify([sample, translation]))
      .digest("hex");
    if (!verifiedLists.has(fingerprint)) return null;
  }
  const pairs = sources.map((sample, index) => ({
    sample,
    translation: targets[index],
  }));
  const parsed = ExamplePairsSchema.safeParse(pairs);
  return parsed.success ? parsed.data : null;
}

export async function migrate(client, { apply = false } = {}) {
  await client.query(apply ? "BEGIN" : "BEGIN READ ONLY");
  try {
    const { rows } = await client.query(String.raw`
      SELECT id, sample, sample_translation FROM word_set_item
      WHERE content_kind IN ('word', 'phrase')
        AND (sample ~ '[;\r\n]' OR sample_translation ~ '[;\r\n]')
        AND example_pairs = jsonb_build_array(
          jsonb_build_object('sample', sample, 'translation', sample_translation))
      ORDER BY id ${apply ? "FOR UPDATE" : ""}`);
    const repairs = [];
    const skipped = [];
    for (const row of rows) {
      const pairs = splitExamples(row.sample, row.sample_translation);
      if (pairs) repairs.push({ id: row.id, pairs });
      else skipped.push(row.id);
    }
    if (apply && repairs.length) {
      await client.query(
        `
        UPDATE word_set_item AS item
        SET example_pairs = repair.pairs, study_example_index = 0,
          content_revision = item.content_revision + 1, updated_at = now()
        FROM jsonb_to_recordset($1::jsonb) AS repair(id uuid, pairs jsonb)
        WHERE item.id = repair.id`,
        [JSON.stringify(repairs)],
      );
    }
    await client.query("COMMIT");
    return {
      mode: apply ? "apply" : "preview",
      cards: repairs.length,
      pairs: repairs.reduce((count, repair) => count + repair.pairs.length, 0),
      skipped,
    };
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
  const client = new Client({ connectionString });
  try {
    await client.connect();
    console.log(
      JSON.stringify(
        await migrate(client, { apply: mode === "--apply" }),
        null,
        2,
      ),
    );
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error("Migration failed.", error.code ?? error.name);
    process.exitCode = 1;
  });
}

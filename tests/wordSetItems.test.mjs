import assert from "node:assert/strict";
import test from "node:test";
import { createPostgresFixture } from "./helpers/postgres.mjs";
import { BaseTranslationResponseSchema } from "../src/app/utils/translationSchema.ts";

test("note API scopes writes and history by owner and language, returning saved selections and revisions", async (t) => {
  const owner = crypto.randomUUID();
  const other = crypto.randomUUID();
  let userId = owner;
  const fixture = await createPostgresFixture({
    "@/auth": { auth: async () => ({ user: { id: userId } }) },
    "next/server": { NextResponse: Response },
  });
  t.after(() => fixture.close());
  const { client, load } = fixture;
  await client.query(
    "INSERT INTO app_user(id,provider,provider_user_id) VALUES ($1,'test','one'),($2,'test','two')",
    [owner, other],
  );
  const repo = load("@/db/wordSetRepo");
  const set = await repo.createWordSet({
    userId: owner,
    name: "Finnish",
    sourceLang: "fi",
    targetLang: "en",
  });
  const route = load("@/app/api/word-sets/[id]/items/route");
  const single = load("@/app/api/word-sets/[id]/items/[itemId]/route");
  const read = (itemId, id = set.id) =>
    single.GET(new Request("http://localhost/items/" + itemId), {
      params: Promise.resolve({ id, itemId }),
    });
  const send = (method, body) =>
    route[method](
      new Request("http://localhost/items", {
        method,
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: set.id }) },
    );
  const pair = {
    sample: "Minä olen.",
    colloquial: "Mä oon.",
    translation: "I am.",
  };
  const card = {
    original: "olla",
    translation: "be",
    contentKind: "word",
    tags: "verb",
    comments: "",
    wordDetails: {},
    examplePairs: [pair],
    studyExampleIndex: 0,
  };
  const input = { sourceLang: "Finnish", targetLang: "English", card };
  userId = other;
  assert.equal((await send("POST", input)).status, 404);
  userId = owner;
  assert.equal(
    (await send("POST", { ...input, targetLang: "Russian" })).status,
    400,
  );
  const stale = await send("POST", {
    ...input,
    card: { original: "olla", translation: "be" },
  });
  assert.equal(stale.status, 400);
  assert.equal(
    (await stale.json()).errorCode,
    "errors.thisWordChangedRefreshBeforeSaving",
  );
  const created = await (await send("POST", input)).json();
  assert.equal(created.item.contentRevision, 0);
  assert.deepEqual(created.item.examplePairs, [pair]);
  const update = { ...card, itemId: created.item.id, studyExampleIndex: null };
  const oldClient = await send("PATCH", update);
  assert.equal(oldClient.status, 400);
  assert.equal(
    (await oldClient.json()).errorCode,
    "errors.thisWordChangedRefreshBeforeSaving",
  );
  const revised = { ...update, contentRevision: 0 };
  const changed = await (await send("PATCH", revised)).json();
  assert.equal(changed.item.contentRevision, 1);
  assert.equal(changed.item.studyExampleIndex, null);
  const conflict = await send("PATCH", revised);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).errorCode, "errors.cardEditConflict");
  const latest = await read(created.item.id);
  assert.match(latest.headers.get("Cache-Control"), /no-store/);
  assert.deepEqual((await latest.json()).item, {
    ...changed.item,
    allowIncomplete: false,
  });
  assert.equal((await read(created.item.id, crypto.randomUUID())).status, 404);
  userId = other;
  assert.equal((await read(created.item.id)).status, 404);
  userId = owner;
  const duplicate = await (await send("POST", input)).json();
  assert.equal(duplicate.skippedCount, 1);
  assert.deepEqual(duplicate.item, changed.item);

  const history = async (user, lang) => {
    const response = {
      original: card.original,
      translation: card.translation,
      type: "verb",
      content_kind: "word",
      details: Object.fromEntries(
        Object.keys(BaseTranslationResponseSchema.shape.details.shape).map(
          (k) => [k, null],
        ),
      ),
      example_usage: [pair],
    };
    return (
      await client.query(
        "INSERT INTO translation_history (user_id,source_lang,target_lang,input_text,response_json) VALUES ($1,$2,'en','olla',$3) RETURNING id",
        [user, lang, JSON.stringify(response)],
      )
    ).rows[0].id;
  };
  const addHistory = (id) => send("POST", { translationHistoryIds: [id] });
  assert.equal((await addHistory(await history(other, "Finnish"))).status, 400);
  assert.equal((await addHistory(await history(owner, "German"))).status, 400);
  const id = await history(owner, "Finnish");
  assert.equal((await (await addHistory(id)).json()).count, 1);
  assert.equal((await (await addHistory(id)).json()).skippedCount, 1);
  const saved = await repo.getWordSetItems(set.id);
  assert.equal(saved.length, 2);
  assert.deepEqual(saved[1].examplePairs, [pair]);
  assert.equal(saved[1].studyExampleIndex, 0);
});

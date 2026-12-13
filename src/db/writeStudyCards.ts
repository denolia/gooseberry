import { sql } from "drizzle-orm";
import { STUDY_CARD_TEMPLATES } from "@/lib/review/templates";

// The caller supplies only the rows written by this statement. Retain all
// existing identities, including temporarily unavailable ones.
export function insertStudyCards(source: "written" | "inserted") {
  const allowed = STUDY_CARD_TEMPLATES.flatMap(({ key, allowedKinds }) =>
    allowedKinds.map((kind) => sql`(${kind}::text, ${key}::text)`),
  );
  return sql`INSERT INTO study_card (word_set_item_id, template_key)
    SELECT item.id, t.key FROM ${sql.identifier(source)} item
    JOIN (VALUES ${sql.join(allowed, sql`, `)}) AS t(kind, key)
      ON item.content_kind = t.kind
    ON CONFLICT (word_set_item_id, template_key) DO NOTHING`;
}

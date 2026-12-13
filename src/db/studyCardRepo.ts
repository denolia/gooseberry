import { studyCard, wordSetItem } from "@/db/schema";
import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import {
  STUDY_CARD_TEMPLATES,
  getStudyCardTemplate,
  type StudyCardTemplateKey,
} from "@/lib/review/templates";

// Match JavaScript String.trim(), including nonbreaking spaces and BOMs that
// PostgreSQL's locale-dependent POSIX whitespace class may not recognize.
const CONTENT_WHITESPACE =
  "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

// Derive availability from note content at read time. Identity and history must
// survive temporarily blank fields, so edits never delete or recreate cards.
export function eligibleStudyCardCondition() {
  return or(
    ...STUDY_CARD_TEMPLATES.map((template) =>
      and(
        eq(studyCard.templateKey, template.key),
        studyCardContentCondition(template.key),
      ),
    ),
  )!;
}

export function studyCardContentCondition(
  key: StudyCardTemplateKey,
  itemAlias?: string,
) {
  const template = getStudyCardTemplate(key);
  const column = (
    field:
      | "contentKind"
      | "original"
      | "translation"
      | "wordDetails"
      | "studyExampleIndex",
  ) =>
    itemAlias
      ? sql`${sql.identifier(itemAlias)}.${sql.identifier(wordSetItem[field].name)}`
      : wordSetItem[field];
  const required = new Set(template.requiredFields);
  // A non-null selection already refers to a complete pair on every write.
  return and(
    sql`${column("contentKind")} IN (${sql.join(
      template.allowedKinds.map((kind) => sql`${kind}`),
      sql`, `,
    )})`,
    required.has("original")
      ? sql`btrim(${column("original")}, ${CONTENT_WHITESPACE}) <> ''`
      : undefined,
    required.has("translation")
      ? sql`btrim(${column("translation")}, ${CONTENT_WHITESPACE}) <> ''`
      : undefined,
    required.has("wordForms")
      ? sql`jsonb_array_length(${column("wordDetails")}->'forms') > 0`
      : undefined,
    required.has("sample") || required.has("sampleTranslation")
      ? sql`${column("studyExampleIndex")} IS NOT NULL`
      : undefined,
  )!;
}

export function availableStudyCardCondition(now: Date) {
  return and(
    eq(studyCard.isSuspended, false),
    or(isNull(studyCard.buriedUntil), lte(studyCard.buriedUntil, now)),
  )!;
}

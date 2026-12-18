import { sql } from "drizzle-orm";
import { fsrsCardState, wordSetItem } from "@/db/schema";
import { studyCardContentCondition } from "@/db/studyCardRepo";
import { FsrsCardState } from "@/lib/review/model";
import { DEFAULT_NEW_WORDS_PER_DAY } from "@/lib/review/settings";
import { studySetCondition, studySetSelection } from "@/db/studyScope";
import type { StudyScope } from "@/lib/review/scope";
import { studyDayQuery } from "@/db/studyDay";

type StudySelection = {
  userId: string;
  now: Date;
  wordSetId?: string;
  scope?: StudyScope;
};

// A word's first saved answer consumes one slot. Keep today's started words
// alongside the rest of the allowance, even after their last new exercise.
function availableStudyWords(input: StudySelection) {
  return sql`
      WITH study_day AS (${studyDayQuery(input.userId, input.now)}), settings AS (
        SELECT coalesce(preference.new_words_per_day, ${DEFAULT_NEW_WORDS_PER_DAY}) AS daily_limit,
          study_day.start_at, study_day.next_start_at
        FROM (SELECT 1) singleton
        CROSS JOIN study_day
        LEFT JOIN user_preference preference ON preference.user_id = ${input.userId}
      ), progress AS (
        SELECT candidate.id, candidate.word_set_id, candidate.position,
          native.first_review_at,
          EXISTS (
            SELECT 1 FROM study_card sibling
            INNER JOIN study_card_import_baseline baseline ON baseline.study_card_id = sibling.id
            WHERE sibling.word_set_item_id = candidate.id AND baseline.user_id = ${input.userId}
              AND ((baseline.baseline_state->>'reps')::integer > 0
                OR (baseline.baseline_state->>'state')::integer <> 0)
          ) AS imported_studied,
          EXISTS (
            SELECT 1 FROM study_card sibling
            INNER JOIN fsrs_card_state projection ON projection.study_card_id = sibling.id
            WHERE sibling.word_set_item_id = candidate.id AND projection.user_id = ${input.userId}
              AND (projection.reps > 0 OR projection.state <> 0)
          ) AS projected_studied
        FROM word_set_item candidate
        INNER JOIN word_set owned_set ON owned_set.id = candidate.word_set_id
        LEFT JOIN (
          SELECT sibling.word_set_item_id, min(coalesce(activity.completed_at, history.reviewed_at)) AS first_review_at
          FROM review_event history
          INNER JOIN study_card sibling ON sibling.id = history.study_card_id
          LEFT JOIN study_activity activity ON activity.review_id = history.id AND activity.user_id = history.user_id
          WHERE history.user_id = ${input.userId} AND history.source = 'gooseberry'
            AND NOT EXISTS (SELECT 1 FROM study_review_undo undo WHERE undo.review_id = history.id)
          GROUP BY sibling.word_set_item_id
        ) native ON native.word_set_item_id = candidate.id
        WHERE owned_set.user_id = ${input.userId}
          AND ${studySetCondition(studySetSelection(input), "owned_set")}
      ), started AS (
        SELECT id, word_set_id, position,
          coalesce(NOT imported_studied AND first_review_at >= start_at AND first_review_at < next_start_at, false) AS started_today
        FROM progress CROSS JOIN settings
        WHERE first_review_at IS NOT NULL OR imported_studied OR projected_studied
      ), used_today AS (
        SELECT word_set_id, count(*) AS used FROM started
        WHERE started_today GROUP BY word_set_id
      ), unseen AS (
        SELECT progress.id, progress.word_set_id, progress.position,
          row_number() OVER (PARTITION BY progress.word_set_id ORDER BY progress.position, progress.id) AS word_number
        FROM progress
        INNER JOIN word_set_item candidate ON candidate.id = progress.id
        WHERE first_review_at IS NULL AND NOT imported_studied AND NOT projected_studied
          -- Reserve a slot only for a word with usable recognition.
          AND EXISTS (
            SELECT 1 FROM study_card candidate_card
            WHERE candidate_card.word_set_item_id = candidate.id
              AND candidate_card.template_key = 'recognition'
              AND NOT candidate_card.is_suspended
              AND (candidate_card.buried_until IS NULL OR candidate_card.buried_until <= ${input.now})
              AND ${studyCardContentCondition("recognition", "candidate")}
          )
      )
      SELECT id, word_set_id, position, NOT started_today AS previous FROM started
      UNION ALL
      SELECT unseen.id, unseen.word_set_id, unseen.position, false FROM unseen CROSS JOIN settings
      LEFT JOIN used_today ON used_today.word_set_id = unseen.word_set_id
      WHERE word_number <= greatest(0, daily_limit - coalesce(used, 0))
  `;
}

// Round-robin across sets by word, before joining exercises. Positions may be
// sparse, and a word with no forms must keep its place when typing is done.
export function studyQueueWords(input: StudySelection) {
  return sql`
    WITH per_set AS (
      SELECT id, word_set_id, previous,
        row_number() OVER (PARTITION BY previous, word_set_id ORDER BY position, id) AS turn
      FROM (${availableStudyWords(input)}) allowed
    )
    SELECT id, previous,
      (row_number() OVER (PARTITION BY previous ORDER BY turn, word_set_id))::integer AS word_number,
      (count(*) OVER (PARTITION BY previous))::integer AS word_count
    FROM per_set
  `;
}

export function studyWordAvailabilityCondition(input: StudySelection) {
  return sql<boolean>`(coalesce(${fsrsCardState.state}, 0) <> ${FsrsCardState.New}
    OR ${wordSetItem.id} IN (SELECT id FROM (${availableStudyWords(input)}) allowed))`;
}

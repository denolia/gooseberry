ALTER TABLE word_set_item
  ALTER COLUMN content_kind SET NOT NULL,
  ALTER COLUMN word_details SET NOT NULL,
  ADD CONSTRAINT word_set_item_content_kind_check
    CHECK (content_kind IN ('word', 'phrase', 'sentence')),
  ADD CONSTRAINT word_set_item_word_details_check CHECK (
    jsonb_typeof(word_details) = 'object'
    AND word_details ? 'forms'
    AND jsonb_typeof(word_details->'forms') = 'array'
  ),
  ADD CONSTRAINT word_set_item_example_pairs_check
    CHECK (jsonb_typeof(example_pairs) = 'array' AND jsonb_array_length(example_pairs) <= 20),
  ADD CONSTRAINT word_set_item_study_example_index_check CHECK (
    study_example_index IS NULL OR (
      study_example_index >= 0
      AND study_example_index < jsonb_array_length(example_pairs)
    )
  );

-- Retain sample, sample_translation and word_forms unchanged for comparison
-- after rollout. Removing them is a separate migration.

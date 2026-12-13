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
    study_example_index IS NULL OR COALESCE((
      content_kind <> 'sentence'
      AND study_example_index >= 0
      AND study_example_index < jsonb_array_length(example_pairs)
      AND jsonb_typeof(example_pairs->study_example_index->'sample') = 'string'
      AND jsonb_typeof(example_pairs->study_example_index->'translation') = 'string'
      AND btrim(example_pairs->study_example_index->>'sample',
        U&'\0009\000A\000B\000C\000D \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
      AND btrim(example_pairs->study_example_index->>'translation',
        U&'\0009\000A\000B\000C\000D \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
    ), false)
  ),
  DROP COLUMN sample,
  DROP COLUMN sample_translation,
  DROP COLUMN word_forms;

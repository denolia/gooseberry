-- Run through migrate.mjs. The same transaction converts and validates the data.
ALTER TABLE word_set_item
  ADD COLUMN content_kind text,
  ADD COLUMN word_details jsonb,
  ADD COLUMN study_example_index integer;

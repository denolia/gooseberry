import { FinnishTranslationResponseSchema } from "../../src/app/utils/translationSchema.ts";
import { loadSource } from "./i18n.mjs";
import * as note from "../../src/lib/vocabulary/note.ts";
export const cardDraft = loadSource(
  new URL("../../src/app/utils/cardDraft.ts", import.meta.url),
  { "@/lib/vocabulary/note": note },
);

export const finnishTranslation = FinnishTranslationResponseSchema.parse({
  original: "mä oon",
  translation: "я есть",
  content_kind: "phrase",
  type: "other",
  details: {
    ...Object.fromEntries(
      Object.keys(FinnishTranslationResponseSchema.shape.details.shape).map(
        (key) => [key, null],
      ),
    ),
    language_variant: "colloquial",
    standard_form: "minä olen",
  },
  example_usage: [
    {
      sample: "Minä olen kotona.",
      colloquial: "Mä oon kotona.",
      translation: "Я дома.",
    },
    {
      sample: "Minä olen täällä.",
      colloquial: "Mä oon täällä.",
      translation: "Я здесь.",
    },
  ],
});

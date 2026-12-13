import { loadSource } from "./i18n.mjs";
import * as note from "../../src/lib/vocabulary/note.ts";

export const mapping = loadSource(
  new URL("../../src/lib/anki/import/mapping.ts", import.meta.url),
  {
    "@/lib/vocabulary/note": note,
  },
);

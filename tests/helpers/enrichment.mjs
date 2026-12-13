import { z } from "zod";
import { loadSource } from "./i18n.mjs";
import * as note from "../../src/lib/vocabulary/note.ts";
export const enrichment = loadSource(
  new URL("../../src/lib/anki/enrichment.ts", import.meta.url),
  {
    zod: { z },
    "@/lib/vocabulary/note": note,
  },
);

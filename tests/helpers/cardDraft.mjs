import { loadSource } from "./i18n.mjs";
import * as note from "../../src/lib/vocabulary/note.ts";
export const cardDraft = loadSource(
  new URL("../../src/app/utils/cardDraft.ts", import.meta.url),
  { "@/lib/vocabulary/note": note },
);

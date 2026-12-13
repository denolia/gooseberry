import assert from "node:assert/strict";
import test from "node:test";
import { detectUiLocale } from "../src/i18n/locale.ts";
import {
  catalogs,
  loadSource,
  messageErrors,
  translations,
} from "./helpers/i18n.mjs";

test("browser detection respects preferences, regional locales, quality and unsupported languages", () => {
  for (const [header, expected] of [
    [null, "en"],
    ["", "en"],
    ["ru-RU,ru;q=0.9,en;q=0.8", "ru"],
    ["en-GB,ru;q=0.9", "en"],
    ["de-DE,ru;q=0.8,en;q=0.7", "ru"],
    ["ru;q=0.2,en-US;q=0.9", "en"],
    ["RU-ru;q=1", "ru"],
    ["fr,ja;q=0.8", "en"],
    ["ru;q=0,en;q=1", "en"],
    ["ru;q=garbage,en", "en"],
    ["ru;q=2,en", "en"],
  ])
    assert.equal(detectUiLocale(header), expected, header);
});

test("structured errors preserve interpolation data and hide private diagnostics", () => {
  const { t } = translations("ru");
  const original = new messageErrors.MessageError("errors.expectedBatchValue", {
    value0: 42,
  });
  const envelope = structuredClone(
    messageErrors.errorEnvelope(original, "errors.invalidRequest"),
  );
  assert.deepEqual(envelope, {
    errorCode: "errors.expectedBatchValue",
    errorValues: { value0: 42 },
  });
  const restored = messageErrors.errorFromResponse(
    envelope,
    "errors.invalidRequest",
  );
  assert.equal(
    messageErrors.formatError(t, restored, "errors.invalidRequest"),
    t("errors.expectedBatchValue", { value0: 42 }),
  );
  assert.equal(
    messageErrors.formatError(
      t,
      new Error("Private diagnostic text"),
      "errors.couldNotSaveSettings",
    ),
    t("errors.couldNotSaveSettings"),
  );
  // Legacy English copy is not used as an identifier or parsed for parameters.
  assert.equal(
    messageErrors.errorFromResponse(
      { error: "Expected batch 42" },
      "errors.invalidRequest",
    ).userMessage.key,
    "errors.invalidRequest",
  );
  assert.equal(
    messageErrors.errorFromResponse(
      { errorCode: "not-a-message-key" },
      "errors.invalidRequest",
    ).userMessage.key,
    "errors.invalidRequest",
  );
});

test("signed-out visitors use the browser language with English fallback for missing messages", async () => {
  const russian = structuredClone(catalogs.ru);
  delete russian.header.signIn;
  const { default: requestConfig } = loadSource(
    new URL("../src/i18n/request.ts", import.meta.url),
    {
      "next/headers": {
        headers: async () =>
          new Headers({ "accept-language": "ru-RU,en;q=0.8" }),
      },
      "next-intl/server": { getRequestConfig: (factory) => factory },
      "@/auth": { auth: async () => null },
      "@/db/profileRepo": {},
      "./locale": { detectUiLocale },
      "../../messages/en.json": catalogs.en,
      "../../messages/ru.json": russian,
    },
  );
  const { locale, messages } = await requestConfig();
  assert.equal(locale, "ru");
  assert.equal(messages.header.signIn, catalogs.en.header.signIn);
  assert.equal(messages.header.profile, catalogs.ru.header.profile);
});

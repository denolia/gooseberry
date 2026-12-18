# Interface localization

> **Active** · [Documentation](../README.md)

## How the language is chosen

Signed-out visitors see the highest-priority supported browser language,
including regional variants such as `ru-RU`. English is the fallback. The
first signed-in visit saves the detected language if the account has no
preference.

In **Profile → Interface language**, choose English or Russian and select
**Save settings**. A successful language change reloads the page. The saved
choice follows the account across devices. The source and target languages,
saved vocabulary and Reader texts are independent of this preference.

Russian messages fall back to English by key. Profile dates use the interface
language and UTC. Deploy [migration 0014](../../migrations/0014_interface_locale.sql)
in [migration order](migrations.md) before enabling the preference.

## Editing translations

- Change [English](../../messages/en.json) and [Russian](../../messages/ru.json)
  together. Keep each message whole and use ICU arguments and plurals. Keep
  language codes, exercise identifiers and Anki fields independent of labels.
- Use `useI18n()` on the client and `getI18n()` on the server. Translate with
  `t(key, values)` when displaying a message, including accessible labels,
  tooltips and notices.
- For user-facing errors, use `MessageError` and the [shared error helpers](../../src/i18n/errors.ts).
  Keep error keys and values through API and worker responses. Supply a
  translated fallback for unexpected failures. Never display raw diagnostics.
- Run `pnpm translations:check` to check for missing or empty messages,
  mismatched arguments and invalid ICU formatting. Follow the
  [project checks](../../README.md#development) for code changes.

A new locale also needs support in language detection, catalog loading, the
Profile selector, the database constraint via a migration and locale tests.

## Quick checks

1. Start with a Russian browser preference on a fresh account. Switch to
   English and verify the saved choice survives a reload and a different
   device. A failed save should leave the current language in place.
2. Check Russian counts for 1, 2, 5 and 21. Check mobile wrapping, keyboard
   labels and error messages. Entered text and set names should stay as saved.

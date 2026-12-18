# Export to Anki

> **Active** · [Documentation](../README.md)

Open a [study set](study-sets.md), choose **Export** and select a format.
Both formats use the note's applicable forms and selected study example.
Standard and colloquial wording share one translation. Choosing **No example**
leaves the example fields empty.

| Format               | Choose it when                                  | What to expect                                                                                |
| -------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Anki deck (`.apkg`)  | You want a ready-to-import deck                 | Styled cards, tags and optional pronunciation. Every note needs a usable prompt and answer.   |
| Spreadsheet (`.csv`) | You want editable text or have incomplete notes | Tab-separated plain text, one row per note. Map the columns to an existing note type in Anki. |

## Cards in an Anki deck

Each note uses **Gooseberry Vocabulary v1**. It can produce recognition,
production, typed answer, word forms and example cards. The cards share the
same note. Stable note identities allow a later export to update a previously
imported note.

Anki's templates can produce a typed card for a sentence that has both source
and translation. [Study in Gooseberry](../study/cards.md) limits sentences to
recognition and production. Anki's answer sides also show saved comments when
present. Review the comments before sharing a deck.

Exports contain vocabulary and templates. They leave out study progress,
original Anki templates and any media from [imported decks](anki-import.md).

## Pronunciation

[Premium](../accounts/profiles-and-premium.md) adds **Include AI pronunciation**
for sets of up to 50 notes. Gooseberry packages source-language MP3s and can
reuse audio generated for the same text and language. If the download exceeds
the size limit, try a smaller set or turn off audio.

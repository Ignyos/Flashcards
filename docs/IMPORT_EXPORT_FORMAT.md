# Import / Export file format

The Import / Export page writes two kinds of JSON file and reads both. This is the
contract that import, subject grouping, and the AI deck-generation prompt build on;
change it deliberately and update `tests/importExport.spec.js` alongside.

## Common header

Every file starts with:

| Key | Type | Notes |
| --- | --- | --- |
| `kind` | `"full-backup"` or `"decks"` | Which shape follows. The importer uses this to pick a path. |
| `schemaVersion` | integer | The IndexedDB version (`DB_VERSION` in `scripts/indexedDb.js`) the file was exported from. Currently `4`. |
| `exportDate` | ISO string | When the file was produced. |

### `schemaVersion` rules on import

- **Newer** than the app's `DB_VERSION` → rejected: "This file was exported from
  a newer version of the app. Update the app and try again."
- **Equal** → accepted as-is.
- **Older** → accepted and passed through the per-version migration ladder, which
  mirrors `onupgradeneeded`. The ladder is empty today.
- **Missing** → treated as the oldest supported version (hand-made minimal deck
  files need not include it).

## `kind: "full-backup"` — everything, for moving to another device

A raw dump of every store, for every student, unmodified. Importing it **replaces
all local data** after confirmation.

```json
{
  "kind": "full-backup",
  "schemaVersion": 4,
  "exportDate": "2026-12-19T18:00:00.000Z",
  "accounts": [ { "id": "…", "name": "Alice", "created": "…", "lastUsed": "…", "settings": { }, "state": { } } ],
  "accountDecks": [ { "accountId": "…", "deckId": "…", "isSelected": true, "selectedCardId": null, "masteredCardIds": [], "pageStates": { } } ],
  "decks": [ { "id": "…", "title": "Biology", "deletedDate": null } ],
  "cards": [ { "id": "…", "deckId": "…", "shortPhrase": "Cell", "phrase": "<p>…</p>", "answer": "<p>…</p>", "deletedDate": null } ],
  "quizzes": [ { "id": "…", "accountId": "…", "completeDate": "…", "allDeckIds": [], "allCardIds": [], "answeredCardIds": [] } ],
  "questionAnswers": [ { "id": "…", "accountId": "…", "quizId": "…", "cardId": "…", "answeredCorrectly": true, "answeredAt": "…" } ],
  "metadata": { "selectedAccountId": "…" }
}
```

- Arrays are the stores as stored, including soft-deleted decks and cards
  (`deletedDate` set). Nothing is filtered or reshaped.
- `questionAnswers[].id` is a random key with no time meaning; `answeredAt` is the
  time axis.
- Filename: `flashcards-backup-<YYYY-MM-DD>.json`.

## `kind: "decks"` — chosen decks, for sharing

Only deck and card content. **No student data**: no accounts, progress, mastery,
quizzes, answers, or settings. Importing adds the decks to the current student.

```json
{
  "kind": "decks",
  "schemaVersion": 4,
  "exportDate": "2026-12-19T18:00:00.000Z",
  "subjects": [],
  "decks": [
    {
      "deckId": "k3Xp9Q",
      "title": "Cell Biology",
      "subjectId": null,
      "cards": [
        { "id": "aB3xYz", "shortPhrase": "Cell", "phrase": "<p>What is a cell?</p>", "answer": "<p>The basic unit of life.</p>" }
      ]
    }
  ]
}
```

- `cards` contains only live cards; soft-deleted cards are excluded. The count
  matches the page's export preview.
- `phrase` and `answer` are HTML as produced by the Quill editor; `shortPhrase` is
  plain text.
- `subjects` and `subjectId` are **reserved** for deck grouping. Export writes
  `[]` and `null`; import ignores both until that feature lands. Do not rely on
  their shape yet.
- Filename: `flashcards-decks-<YYYY-MM-DD>.json`.

### Minimal hand-made deck file

For tools that only generate content (for example the planned AI prompt), this is
sufficient. `kind` is recommended; `schemaVersion`, `exportDate`, `subjects`, and
`subjectId` may be omitted.

```json
{
  "kind": "decks",
  "decks": [
    {
      "deckId": "any-unique-string",
      "title": "Deck title",
      "cards": [
        { "id": "any-unique-string", "shortPhrase": "Short label", "phrase": "<p>Question</p>", "answer": "<p>Answer</p>" }
      ]
    }
  ]
}
```

## Import

One Import button. The importer reads `kind`; if absent it infers `full-backup`
from a top-level `accounts` array, or `decks` from a non-empty top-level `decks`
array whose entries have `cards`. Anything else is rejected as unrecognized.

Order of operations: detect kind → check `schemaVersion` → migrate → validate the
whole file → confirm → write → reload app state. The whole file is validated
before anything is written; any invalid record rejects the file with a message
naming the first problem and its location (for example
`decks[1].cards[0].id is missing.`). There are no partial imports. Unknown fields
on records are ignored.

- **Full backup** → a modal states that all current data for all students on
  this device will be replaced and shows what the backup contains. On confirm,
  every store is cleared and the file's rows written in a single transaction; if
  anything fails the database is left untouched. The selected student is
  restored if present in the file, otherwise cleared.
- **Decks** → added to the current student (an error if none is selected). For
  each `deckId` that student already has, a modal asks to **Replace** (title and
  cards are replaced; cards not in the file are removed) or **Skip**. Dismissing
  the modal counts as Skip. Each deck is written in its own transaction.
  `subjects` and `subjectId` are ignored for now.

Because decks are shared rows linked to students, importing a decks file whose
`deckId` already exists for a *different* student updates that shared deck's title
and cards without a prompt (it is not a conflict for the importing student). Deck
files generated by other tools should use fresh ids to avoid touching existing
decks.

After a successful import the page's export preview and deck picker refresh
without a reload.
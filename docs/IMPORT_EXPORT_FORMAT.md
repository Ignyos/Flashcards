# Import / Export file format

The Import / Export page writes and reads a single JSON document. This is the
contract that the import-persistence, subject-grouping, and AI deck-generation work
build on; change it deliberately and update `tests/importExport.spec.js` alongside.

## Top level

```json
{
  "exportDate": "2026-12-19T18:00:00.000Z",
  "accountName": "Alice",
  "decks": [],
  "quizHistory": [],
  "questionAnswers": [],
  "masteryData": [],
  "settings": {}
}
```

| Key | Type | Notes |
| --- | --- | --- |
| `exportDate` | ISO string | When the file was produced. |
| `accountName` | string | Display name of the exporting student. Not an id; accounts are matched by name on import, if at all. |
| `decks` | `Deck[]` | Empty array when "Decks" was unchecked. |
| `quizHistory` | `Quiz[]` | Raw `Quiz` records for the account. Empty when "Quiz History" was unchecked. |
| `questionAnswers` | `QuestionAnswer[]` | Raw `QuestionAnswer` records for the account. Exported together with `quizHistory`. |
| `masteryData` | `Mastery[]` | Per-deck mastered card ids. Empty when "Mastery Data" was unchecked. |
| `settings` | `AccountSettings` or `{}` | The account's settings object. `{}` when "Settings" was unchecked. |

Every key is always present; unchecked sections export as empty values rather than
being omitted. The filename is `flashcards-data-<accountName>-<YYYY-MM-DD>.json`.

## `Deck`

```json
{
  "deckId": "k3Xp9Q",
  "title": "Biology",
  "cards": [
    { "id": "aB3xYz", "shortPhrase": "Cell", "phrase": "<p>What is a cell?</p>", "answer": "<p>The basic unit of life.</p>" }
  ]
}
```

- `cards` contains only live cards; soft-deleted cards (`deletedDate` set) are
  excluded. The count matches the page's export preview.
- `phrase` and `answer` are HTML as produced by the Quill editor. `shortPhrase` is
  plain text.
- Card `id`s are the stored primary keys (6-character alphanumeric).

## `Mastery`

```json
{ "deckId": "k3Xp9Q", "deckTitle": "Biology", "masteredCardIds": ["aB3xYz"] }
```

## `Quiz` and `QuestionAnswer`

These are the stored records, unmodified. The fields that matter to consumers:

- `Quiz`: `id`, `accountId`, `completeDate` (ISO or `null` while open),
  `allDeckIds`, `allCardIds`, `answeredCardIds`.
- `QuestionAnswer`: `id` (random key, no time meaning), `accountId`, `quizId`,
  `cardId`, `answeredCorrectly`, `answeredAt` (ISO). Use `answeredAt`, never
  `id`, for anything time-related.

## Import

The importer accepts any document that has at least one of: an array at `decks`,
an array at `quizHistory` (or the legacy key `quizzes`), an array at
`masteryData`, or an object at `settings`. Anything else is rejected as
unrecognized. The user is asked whether to overwrite or merge.

Import currently updates in-memory state only and does not persist to IndexedDB;
see the import-persistence task for the planned behavior.

## Minimal deck-only file

For tools that only generate content (for example the planned AI prompt), this is
sufficient:

```json
{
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

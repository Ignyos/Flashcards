# Persisting imported data to IndexedDB

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Rework Import / Export into two clearly separated paths and make import actually
persist:

- **Full backup** — export everything (all students and their data) and restore it
  on another device by replacing the local database.
- **Deck file** — export a chosen set of decks with their cards only, no student
  data, and import such a file into the current student. This is the shape shared
  between people and targeted by the planned AI deck-generation prompt.

Both file kinds carry a `kind` and a `schemaVersion` so the importer can tell them
apart and reject or migrate files from other versions of the app.

## Design decisions (agreed)

| Topic | Decision |
| --- | --- |
| Export UI | One Export section with a choice: *Everything* or *Decks only* (with a deck picker). |
| Import UI | One Import button. The file's `kind` (falling back to shape) decides the path. |
| Full-backup import | **Replace everything** after a strong confirmation. True restore; no merge option. |
| Deck-file import | Added to the **current student**. If a deck id already exists for that student, confirm overwrite **per deck**; otherwise add. |
| Invalid records | **Reject the whole file** and alert the user. Nothing is written. |
| Confirmations | App modal (`app.confirm` style), not `window.confirm`. |
| Subjects | Deck file **reserves** `subjects: []` at the top level and `subjectId: null` on each deck. Written as empty/null today; importer ignores both until `feature.deck-subject-groups` lands. Not designed here. |
| Versioning | Top-level `schemaVersion` = the IndexedDB version the file was exported from (currently 4). One number, one migration ladder, shared with `onupgradeneeded`. |

## File shapes

```jsonc
// kind: "full-backup"
{
  "kind": "full-backup",
  "schemaVersion": 4,
  "exportDate": "…",
  "accounts": [ /* Account rows incl. settings and state */ ],
  "accountDecks": [ /* AccountDeck rows */ ],
  "decks": [ /* Deck rows */ ],
  "cards": [ /* Card rows */ ],
  "quizzes": [ /* Quiz rows */ ],
  "questionAnswers": [ /* QuestionAnswer rows */ ],
  "metadata": { "selectedAccountId": "…" }
}

// kind: "decks"
{
  "kind": "decks",
  "schemaVersion": 4,
  "exportDate": "…",
  "subjects": [],
  "decks": [
    { "deckId": "…", "title": "…", "subjectId": null,
      "cards": [ { "id": "…", "shortPhrase": "…", "phrase": "<p>…</p>", "answer": "<p>…</p>" } ] }
  ]
}
```

## Acceptance criteria

### Export

- [x] The Export section offers **Everything** or **Decks only**. *Everything* is
      described as including every student's decks, progress, and settings, so the
      choice is self-explanatory. *Decks only*
      shows a picker listing the current student's decks (title + live card count)
      with select-all; the Export button is disabled until at least one deck is
      chosen.
- [x] *Everything* writes a `kind: "full-backup"` file containing every row of
      every store (`account`, `accountDeck`, `deck`, `card`, `quiz`,
      `questionAnswer`) plus `metadata`, unmodified.
- [x] *Decks only* writes a `kind: "decks"` file with the chosen decks and their
      **live** cards (soft-deleted excluded), `subjects: []`, and `subjectId: null`
      on each deck. No account, quiz, answer, or mastery data.
- [x] Both files carry `schemaVersion` equal to the current IndexedDB version and
      `exportDate`. Filenames distinguish the kinds, e.g.
      `flashcards-backup-<YYYY-MM-DD>.json` and
      `flashcards-decks-<YYYY-MM-DD>.json`.
- [x] The export preview reflects the current choice (store counts for
      *Everything*; deck and card counts for the chosen decks for *Decks only*).

### Import: detection and validation

- [x] The importer reads `kind`. If absent, it infers `full-backup` from a
      top-level `accounts` array or `decks` from a top-level `decks` array whose
      entries have `cards`; anything else is rejected as unrecognized.
- [x] `schemaVersion` **newer** than the app's → rejected: "This file was exported
      from a newer version of the app. Update the app and try again." **Equal** →
      accepted. **Older** → accepted and passed through the per-version migration
      ladder (empty today; structured so a rung can be added per DB version bump).
      **Missing** → treated as the oldest supported version.
- [x] The whole file is validated before anything is written. Any invalid record
      (deck without `title` or `deckId`, card without `id`, backup row missing its
      key, unknown `kind`) rejects the file with a message naming the first problem
      and its location. No partial writes.
- [x] Unknown fields on records (for example a future `subjectId` value or
      `subjects` entries) are ignored, not rejected.

### Import: full backup

- [x] A strong confirmation modal states that **all current data for all students
      will be replaced**. Cancelling writes nothing.
- [x] On confirm, every store is cleared and the file's rows are written, then
      `metadata.selectedAccountId` is restored if that account exists in the file,
      otherwise cleared. `stateMgr` reloads and the app shows the restored data
      without a manual refresh.
- [x] A reload after import shows the same data (persistence verified).

### Import: deck file

- [x] Decks are added to the **current student**: `Deck` + `Card` rows written,
      `AccountDeck` link created. A deck file cannot be imported when no student is
      selected (clear message).
- [x] For each deck whose `deckId` already exists for the current student, an app
      modal asks to overwrite that deck. **Overwrite** replaces the deck's title and
      cards (cards not present in the file are removed). **Skip** leaves it
      untouched. Both choices are reported in the summary.
- [x] Imported `subjects` and `subjectId` values are ignored for now.
- [x] Success feedback summarizes what happened, e.g. "Imported 3 decks (1
      overwritten, 1 skipped), 42 cards." `stateMgr` reloads and the export preview
      and deck lists update without a manual refresh.

### Tests and docs

- [x] Full-backup round trip: seed two students with decks, cards, quizzes,
      answers, mastery and settings → export *Everything* → reset DB → import →
      `page.reload()` → every store matches the seed, selected student restored.
- [x] Deck-file round trip: export two of three decks → fresh student → import →
      only those two decks exist for that student, cards match, no quiz/answer rows
      were created.
- [x] Deck-file overwrite and skip paths; import with no student selected.
- [x] Version handling: newer `schemaVersion` rejected with the expected message;
      missing `schemaVersion` on a minimal deck file accepted.
- [x] Whole-file rejection: a deck file with one invalid card among valid ones
      writes nothing.
- [x] Detection by `kind` and by shape when `kind` is absent.
- [x] Existing in-memory merge/overwrite tests in `tests/importExport.spec.js` are
      replaced; the export tests are updated to the new shapes.
- [x] `docs/IMPORT_EXPORT_FORMAT.md` rewritten for the two kinds, `schemaVersion`
      rules, the reserved subject fields, and the minimal hand-made deck file.
- [x] `pages/importExport/about.md` checklist updated.

## Notes

**Slice 1 (export) done.** `dbCtx.exporter` (`scripts/indexedDb.js`) builds both
shapes as pure data: `fullBackup()`, `decks(deckIds)`, `counts()`, plus a
`dumpStore()` helper. `DB_VERSION` is now a named constant shared by
`indexedDB.open` and the exporters. The page keeps only UI: mode radios, the deck
picker (built in `load()` from `stateMgr.decks`), mode-aware preview, and
`exportData()` delegating to the exporter. Tests: 7 export tests across
`export: full backup`, `export: decks only`, and `dbCtx.exporter`, including a
second seeded student to prove decks-only exports never leak another student's
data. Format doc rewritten; import section marked as specification pending.

**Slice 2 (import core) done.** `dbCtx.importer` (`scripts/indexedDb.js`), no
UI: `detectKind` (explicit `kind`, shape fallback; an empty `decks` array is not
a decks file), `checkVersion` (newer → the agreed message; missing → oldest
supported; too old / non-integer → rejected), `migrate` (empty ladder, stamps
`DB_VERSION`, does not mutate input), `validate` (collects every problem with its
location, `errors[0]` is the user message; unknown fields ignored),
`restoreFullBackup` (one transaction: clear all seven stores, put every row through
the model constructors, restore `selectedAccountId` if present; abort leaves the
database untouched and surfaces the first request error), and
`importDecks(data, accountId, decide)` (per-deck transaction; `decide` is awaited
for conflicts and returns `"overwrite"` or `"skip"`; overwrite replaces title and
card set, skip leaves everything including the `AccountDeck` link). 14 tests in
`tests/importer.spec.js`, including an atomicity test that forces a
`ConstraintError` mid-restore.

**Slice 3 (page wiring, tests, docs) done.** Added `app.choose()` to
`scripts/app.js`: a promise-based modal with title, message, and labeled buttons
(`danger` styling for destructive ones); resolves `null` on backdrop dismiss. The
page's import path is now detect → version → migrate → validate → confirm →
write → `afterImport()` (reloads `stateMgr`, header, deck picker, preview).
`importFile()` returns a promise so tests can await the whole flow. Full-backup
confirm shows what the file contains; deck conflicts ask Replace / Skip per deck,
dismiss = Skip. Feedback summarizes counts. 11 UI tests in
`tests/importExport.spec.js` drive the real modals via a MutationObserver helper:
validation/detection (5), decks file (4, incl. reload persistence and the other
student untouched), full backup (2, incl. export → wipe → restore → reload
round-trip). `docs/IMPORT_EXPORT_FORMAT.md` import section is now the implemented
behavior; `about.md` checklist updated. Suite: 85 tests.

**Known consequence, documented not changed:** decks are shared rows. Importing a
decks file whose `deckId` already exists for a *different* student is not a
conflict for the importing student, so the shared `Deck`/`Card` rows are updated
without a prompt. Generated deck files should use fresh ids.

**Deviations from the original criteria:** the strong-confirmation modal uses
`app.choose()` rather than extending `app.confirm()`, since the latter is
callback-based with fixed OK/Cancel buttons. The decks-file "no student" check
reads `stateMgr.account` at import time rather than disabling the button, so a
backup can still be restored when no student is selected.

**Original planning notes (for history):** before this task, `importData` assigned
parsed arrays onto `stateMgr` fields nothing read and never touched `dbCtx`. The
three slices above were the planned order and were followed as written.

Prerequisites merged into `dev`: #5, #6, #7. This task unblocks
`feature.bring-your-own-ai-deck-generation`, which should target the `kind:
"decks"` shape. `feature.deck-subject-groups` will populate the reserved
`subjects` / `subjectId` fields and teach the importer to honor them.
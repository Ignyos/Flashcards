# Persisting imported data to IndexedDB

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Make the Import / Export page's import actually restore data: write imported decks,
cards, quiz history, answers, mastery, and settings to IndexedDB for the current
account so they survive a reload, then refresh application state so the UI reflects
them immediately.

## Acceptance criteria

### Persistence

- [ ] Importing a file conforming to `docs/IMPORT_EXPORT_FORMAT.md` writes every
      present section to IndexedDB for the **current account**. Reloading the app
      shows the imported decks, cards, stats, and settings.
- [ ] **Decks and cards:** each imported deck becomes a `Deck` row plus an
      `AccountDeck` link for the current account; each card becomes a `Card` row.
      Imported ids are preserved so mastery and answers keep pointing at the right
      cards. Where an imported deck id already exists, merge updates the deck's
      title and cards; overwrite replaces them.
- [ ] **Quiz history and answers:** `quizHistory` and `questionAnswers` rows are
      written with `accountId` rewritten to the current account. Answers without
      `answeredAt` (files produced before #6) are given `answeredAt` from a
      timestamp-shaped `id` if present, otherwise the import time, and a fresh
      random `id`.
- [ ] **Mastery:** `masteredCardIds` are written onto the matching `AccountDeck`;
      merge unions with existing ids, overwrite replaces them.
- [ ] **Settings:** merge shallow-merges into the current settings and re-applies
      the `masteryWindowDays` clamp via `new AccountSettings(...)`; overwrite
      replaces them. Either way the account row is updated.
- [ ] Imports from a different account name are allowed; the data is attached to
      the current account. The importer never creates or switches accounts.

### Overwrite vs merge

- [ ] The existing overwrite/merge prompt is kept. **Overwrite** removes the current
      account's `AccountDeck` links, quizzes, and answers before writing, and
      replaces settings. Shared `Deck` and `Card` rows still referenced by another
      account are left in place.
- [ ] **Merge** adds without deleting: new decks are linked, existing decks are
      updated, quizzes and answers are appended, mastery is unioned.
- [ ] Overwrite confirmation uses the app's `app.confirm` modal rather than
      `window.confirm`, so it can be styled and tested like other destructive
      actions. Cancelling the prompt performs merge, as today.

### Validation and feedback

- [ ] Invalid JSON and unrecognized structure keep their current error messages.
      Per-record problems (a card with no `id`, a deck with no `title`) are
      reported in the feedback area with a count and the import of valid records
      still completes.
- [ ] Partial failure mid-import leaves a clear message and does not silently
      report success. Where practical, decks and cards for one deck are written in
      a single transaction.
- [ ] Success feedback states what was written, for example
      "Imported 3 decks, 42 cards, 5 quizzes, 60 answers."
- [ ] After a successful import, `stateMgr` is reloaded and the page's export
      preview counts update without a manual refresh.

### Tests and docs

- [ ] `tests/importExport.spec.js`: round-trip test — export, reset the database,
      import the file into a fresh account, assert decks/cards/quizzes/answers/
      mastery/settings are all present in IndexedDB and survive `page.reload()`.
- [ ] Tests for merge vs overwrite at the database level, legacy
      `questionAnswers` without `answeredAt`, a deck-only minimal file, and a file
      with one invalid card among valid ones.
- [ ] Remove the in-memory-only assertions from the existing merge/overwrite
      tests (they currently check `stateMgr.decks` titles and `stateMgr.account.settings`).
- [ ] `docs/IMPORT_EXPORT_FORMAT.md`: replace the "updates in-memory state only"
      caveat with the persisted behavior, including the legacy-answer handling.
- [ ] Update `pages/importExport/about.md` import checklist items that this
      completes.

## Notes

Current behavior (`pages/importExport/importExport.js` `importData`) assigns the
parsed arrays straight onto `stateMgr` fields such as `stateMgr.quizHistory` and
`stateMgr.masteryData`, which nothing else reads, and never touches `dbCtx`. The
success message is therefore misleading today.

Relevant plumbing already exists: `dbCtx.deck.add/update`,
`dbCtx.accountDeck.addOrUpdate` (uses `put`), `dbCtx.card.add/update`,
`dbCtx.quiz.add` and `dbCtx.questionAnswer.add` (now reject on error and prune by
the account's own settings), `dbCtx.quiz.deleteAllForAccount`,
`dbCtx.questionAnswer.deleteAllForAccount`, and `stateMgr.loadSite()`.

Decks are shared rows linked to accounts through `AccountDeck`; this is why
overwrite must only unlink the current account rather than delete `Deck` rows.

Prerequisites all merged into `dev`: #5 (handlers reject), #6 (`answeredAt`),
#7 (exports contain cards; format documented).

This task unblocks `feature.bring-your-own-ai-deck-generation`. Keep the import
code tolerant of the minimal deck-only file shape documented in the format doc,
since that is what generated content will look like. If
`feature.deck-subject-groups` lands first, imported decks may carry an optional
subject reference; ignore unknown deck fields rather than rejecting them.

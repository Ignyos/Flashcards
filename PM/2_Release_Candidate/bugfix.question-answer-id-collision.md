# QuestionAnswer id can collide within the same millisecond

**Type:** bugfix  
**Owner:**  
**Related issue/PR:**  

## Goal

Make `QuestionAnswer` primary keys unique regardless of how quickly answers are
recorded, so a fast sequence of answers never fails with a key collision.

## Acceptance criteria

- [x] `QuestionAnswer.id` no longer defaults to a bare `new Date().toISOString()`.
      ~~Use a value that is unique within a millisecond (for example timestamp plus a
      `newId()` suffix) while remaining sortable by time~~ — superseded: `id` is
      now a random `newId(8)` key with no time meaning, and a new `answeredAt`
      ISO field carries the timestamp (see Resolution).
- [x] Every reader that parses `id` as a date (`new Date(answer.id)` in
      `scripts/indexedDb.js` pruning and any stats code) still works with the new
      format, or is switched to a dedicated timestamp field.
- [x] ~~Existing records with the old id format remain readable; no migration
      breaks stats or pruning for current users.~~ — superseded by the decision
      that the app has no users yet (R&D phase): the IndexedDB version is bumped
      to 4 and the `questionAnswer` store is dropped and recreated on upgrade.
      Other stores are untouched.
- [x] A test in `tests/indexedDb.spec.js` adds several answers in a tight loop with
      default ids and asserts they all persist. Remove the explicit-id workaround
      and its comment in `tests/state.spec.js` once this passes.

## Notes

**Resolution (branch `bugfix/question-answer-id-collision`):**

Investigation found 12 call sites that parse `id` as a date across
`indexedDb.js` (pruning, recent-answer filter, mastery detection incl. the
streak-window check, card performance), `stats.js` and `customQuiz.js`, plus the
string-range filter in `byAccountId`. V8 rejects any suffix on an ISO string, so
a "timestamp + suffix" id would have turned every one of those into `NaN` and
silently corrupted ordering. Since the app has no users, the cleaner fix was
chosen instead of a compatibility shim:

- `dataModels.js`: `QuestionAnswer.id` defaults to `newId(8)`; new
  `answeredAt` field defaults to `new Date().toISOString()`.
- `indexedDb.js`: DB version 3 → 4; `onupgradeneeded` deletes the
  `questionAnswer` store when upgrading from < 4 (recreated by the existing
  create-if-missing block). All 12 readers switched to `answeredAt`.
- `stats.js`, `customQuiz.js`: sorts switched to `answeredAt`.
- `seedData.js`: synthetic timestamps now go to `answeredAt`, not `id`.
- Tests: `indexedDb.spec.js` gains a v3 → v4 migration test, a 25-answers-in-
  one-millisecond persistence test, and three "answeredAt is the time axis"
  tests that seed ids in the opposite order to time to prove `byAccountId`,
  `_detectNewlyMasteredCards`, and `_calculateCardPerformance` do not read `id`.
  All five fail against the previous source. `state.spec.js` and
  `importExport.spec.js` no longer need explicit ids.
- Manually verified via the in-app seed helpers: 24 answers across 3 quizzes,
  all unique 8-char ids with valid `answeredAt`; Stats renders per-card
  percentages with no `NaN`; Custom Quiz loads clean; no console errors.

Suite: 63 tests, green.

Surfaced by the first CI run of `chore.automated-testing`: a `state.spec.js` test
that recorded three answers back-to-back passed on Windows but failed on the
faster Ubuntu runner with `"Answer not added"` (IndexedDB `ConstraintError`),
because two answers received the same millisecond timestamp as their primary key.

`pages/quiz/quiz.js` `submitAnswer` uses the default id in production. A human
cannot realistically answer twice in one millisecond, so user impact today is
low, but the import-persistence work will write answers in bulk and will hit this
immediately.

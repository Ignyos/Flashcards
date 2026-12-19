# QuestionAnswer id can collide within the same millisecond

**Type:** bugfix  
**Owner:**  
**Related issue/PR:**  

## Goal

Make `QuestionAnswer` primary keys unique regardless of how quickly answers are
recorded, so a fast sequence of answers never fails with a key collision.

## Acceptance criteria

- [ ] `QuestionAnswer.id` no longer defaults to a bare `new Date().toISOString()`.
      Use a value that is unique within a millisecond (for example timestamp plus a
      `newId()` suffix) while remaining sortable by time, since
      `questionAnswer.add` pruning and stats ordering sort by `id` as a date.
- [ ] Every reader that parses `id` as a date (`new Date(answer.id)` in
      `scripts/indexedDb.js` pruning and any stats code) still works with the new
      format, or is switched to a dedicated timestamp field.
- [ ] Existing records with the old id format remain readable; no migration
      breaks stats or pruning for current users.
- [ ] A test in `tests/indexedDb.spec.js` adds several answers in a tight loop with
      default ids and asserts they all persist. Remove the explicit-id workaround
      and its comment in `tests/state.spec.js` once this passes.

## Notes

Surfaced by the first CI run of `chore.automated-testing`: a `state.spec.js` test
that recorded three answers back-to-back passed on Windows but failed on the
faster Ubuntu runner with `"Answer not added"` (IndexedDB `ConstraintError`),
because two answers received the same millisecond timestamp as their primary key.

`pages/quiz/quiz.js` `submitAnswer` uses the default id in production. A human
cannot realistically answer twice in one millisecond, so user impact today is
low, but the import-persistence work will write answers in bulk and will hit this
immediately.

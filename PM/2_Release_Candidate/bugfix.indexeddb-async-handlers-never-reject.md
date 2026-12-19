# IndexedDB async success handlers never reject

**Type:** bugfix  
**Owner:**  
**Related issue/PR:**  

## Goal

Make every `dbCtx` operation settle its promise even when post-write work fails,
and remove the data layer's dependency on the `stateMgr` global, so a failure
surfaces as an error instead of silently freezing the UI.

## Acceptance criteria

- [x] Every `request.onsuccess = async function` handler in `scripts/indexedDb.js`
      (`questionAnswer.add`, `quiz.add`, `quiz.results`) wraps its body so any
      thrown error calls `reject(error)`; no code path can leave the returned
      promise pending.
- [x] `quiz.add` and `questionAnswer.add` no longer read
      `stateMgr.account.settings`. Pass the needed settings in as a parameter or
      move the history-pruning into the callers that already have the account.
- [x] Callers in `scripts/state.js` and `pages/` are updated for any signature
      change, with no change to user-visible behavior.
- [x] Tests prove the fix: calling `quiz.add` / `questionAnswer.add` in the harness
      without a booted `stateMgr` rejects promptly (well under the test timeout)
      rather than hanging, and the existing pruning behavior still passes.
- [x] Remove the raw-request workaround in `tests/importExport.spec.js`
      (`seedAndOpenPage`) once `dbCtx` can be used directly for seeding.

## Notes

**Resolution (branch `bugfix/indexeddb-async-handlers`):**

- `questionAnswer.add(answer, settings = null)` and `quiz.add(quiz, settings = null)`:
  the `onsuccess` body is wrapped in `try/catch → reject(error)`. When `settings`
  is omitted they load the record's own account via `dbCtx.account.byId` and use
  its stored settings, so no caller had to change and the data layer no longer
  reads `stateMgr`. `onerror` now rejects with the real `DOMException`
  (e.g. `ConstraintError`) rather than a string.
- Removed the outer `try/catch` that swallowed `getObjectStore` failures and
  returned `undefined` as if the write had succeeded; those now reject.
- `quiz.results` gained the same `try/catch → reject` wrapper.
- The one remaining `stateMgr` reference in `indexedDb.js`
  (`_updateMasteredCardsCache`) is an optional, guarded cache sync outside any
  request handler, left as is.
- 8 new tests in `tests/indexedDb.spec.js` ("quiz and questionAnswer add"):
  pruning by streak threshold and by window, explicit-settings override,
  duplicate-key rejection with `ConstraintError` in under 2 s for both stores,
  rejection when the account cannot be loaded, quiz pruning by stats window, and
  `quiz.results`. All 8 time out against the original code and pass with the fix.
- `tests/importExport.spec.js` seeds through `dbCtx` again; the seeded answer ids
  were moved to recent timestamps because `add()` now (correctly) prunes answers
  outside the mastery window on insert.

Suite: 58 tests, green.

Found while writing `tests/importExport.spec.js` in `chore.automated-testing`.
Pattern at fault:

```js
return new Promise((resolve, reject) => {
   request.onsuccess = async function(event) {
      const x = stateMgr.account.settings.foo   // throws if stateMgr undefined
      await dbCtx.other.work()                  // or anything here throws
      resolve()                                 // never reached
   };
   request.onerror = () => reject(...)          // not triggered by handler errors
});
```

The `async` callback returns its own detached promise, so a throw becomes an
unhandled rejection while the outer promise the caller awaits stays pending
forever. In the app this presents as an action that silently stops responding.

Design note: the pruning in `quiz.add` and `questionAnswer.add` runs after the
write transaction has already committed and depends on a UI-layer global. Prefer
an explicit `settings` argument (or a separate `prune*` method called by the
caller) over reading `stateMgr` from the data layer.

Fix before the import-persistence work, which will write quizzes and answers
through these methods.

# IndexedDB async success handlers never reject

**Type:** bugfix  
**Owner:**  
**Related issue/PR:**  

## Goal

Make every `dbCtx` operation settle its promise even when post-write work fails,
and remove the data layer's dependency on the `stateMgr` global, so a failure
surfaces as an error instead of silently freezing the UI.

## Acceptance criteria

- [ ] Every `request.onsuccess = async function` handler in `scripts/indexedDb.js`
      (`questionAnswer.add`, `quiz.add`, `quiz.results`) wraps its body so any
      thrown error calls `reject(error)`; no code path can leave the returned
      promise pending.
- [ ] `quiz.add` and `questionAnswer.add` no longer read
      `stateMgr.account.settings`. Pass the needed settings in as a parameter or
      move the history-pruning into the callers that already have the account.
- [ ] Callers in `scripts/state.js` and `pages/` are updated for any signature
      change, with no change to user-visible behavior.
- [ ] Tests prove the fix: calling `quiz.add` / `questionAnswer.add` in the harness
      without a booted `stateMgr` rejects promptly (well under the test timeout)
      rather than hanging, and the existing pruning behavior still passes.
- [ ] Remove the raw-request workaround in `tests/importExport.spec.js`
      (`seedAndOpenPage`) once `dbCtx` can be used directly for seeding.

## Notes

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

# Adding automated unit and integration tests

**Type:** chore  
**Owner:**  
**Related issue/PR:**  

## Goal

Introduce an automated test suite so core logic and key user flows can be verified
on every change instead of relying only on manual browser checks.

## Acceptance criteria

- [ ] Choose and document a test runner that fits the app's no-build, global-script
      architecture (scripts are plain `<script>` tags with shared globals such as
      `stateMgr`, `dbCtx`, `page`, and `messageCenter`). Record the decision and
      how to run the tests in `README.md` or a `docs/` note.
- [ ] Add a `package.json` (or equivalent) with a single `test` command that runs
      the whole suite locally; the production site must remain deployable as static
      files with no build step.
- [ ] Unit tests cover pure logic in `scripts/dataModels.js` (defaults, clamping
      such as `masteryWindowDays` vs `reviewCycleDays`, list-item mapping) and
      `scripts/helpers.js`.
- [ ] Integration tests cover `scripts/indexedDb.js` and `scripts/state.js`
      against a fake or in-memory IndexedDB, including account creation, deck and
      card CRUD, and quiz creation/answer tracking.
- [ ] Integration tests cover the Import / Export page's import validation
      (invalid JSON, unrecognized structure, merge vs. overwrite) and export payload
      shape, so the format is locked down before the AI deck-generation workflow
      depends on it.
- [ ] Tests run in CI via a GitHub Actions workflow on pull requests into `dev` and
      `main`, and a failing suite blocks the merge.
- [ ] Document how to add tests for a new page so future tasks include coverage.

## Notes

The app has no module system or bundler; pages assign to a global `page` object and
rely on `window.onload` wiring in `index.html`. Candidate approaches to evaluate:

- A browser-based runner (e.g. Playwright Test or Vitest in browser mode) that loads
  `index.html` from a static server and exercises real IndexedDB, matching how the
  app is already verified manually.
- A Node runner (e.g. Vitest or Node's built-in `node:test`) with `fake-indexeddb`
  and a small shim that loads the global scripts into a jsdom window.

Prefer the option that requires the fewest changes to production code. If light
refactoring is needed to make code testable (for example, exposing a function
instead of an inline closure), keep it behavior-preserving and note it here.

Prioritize coverage of the Import / Export format and IndexedDB persistence first,
since the planned import-persistence fix, subject grouping, and AI deck-generation
tasks all depend on them.

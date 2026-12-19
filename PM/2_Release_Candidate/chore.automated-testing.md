# Adding automated unit and integration tests

**Type:** chore  
**Owner:**  
**Related issue/PR:**  

## Goal

Introduce an automated test suite so core logic and key user flows can be verified
on every change instead of relying only on manual browser checks.

## Acceptance criteria

- [x] Choose and document a test runner that fits the app's no-build, global-script
      architecture (scripts are plain `<script>` tags with shared globals such as
      `stateMgr`, `dbCtx`, `page`, and `messageCenter`). Record the decision and
      how to run the tests in `README.md` or a `docs/` note.
- [x] Add a `package.json` (or equivalent) with a single `test` command that runs
      the whole suite locally; the production site must remain deployable as static
      files with no build step.
- [x] Unit tests cover pure logic in `scripts/dataModels.js` (defaults, clamping
      such as `masteryWindowDays` vs `reviewCycleDays`, list-item mapping) and
      `scripts/helpers.js`.
- [x] Integration tests cover `scripts/indexedDb.js` and `scripts/state.js`
      against a fake or in-memory IndexedDB, including account creation, deck and
      card CRUD, and quiz creation/answer tracking.
- [x] Integration tests cover the Import / Export page's import validation
      (invalid JSON, unrecognized structure, merge vs. overwrite) and export payload
      shape, so the format is locked down before the AI deck-generation workflow
      depends on it.
- [x] Tests run in CI via a GitHub Actions workflow on pull requests into `dev` and
      `main`, and a failing suite blocks the merge.
- [x] Document how to add tests for a new page so future tasks include coverage.

## Notes

**Decision (slice 1):** Playwright Test is the single runner. The app's scripts are
implicit globals that cannot be ES-imported, and `indexedDb.js` opens the database
at load time, so a real browser with real IndexedDB avoids any shim and matches how
the app was already verified manually. Alternatives considered: `node:test` +
Playwright hybrid (two runners), and Vitest + jsdom + `fake-indexeddb` (needs a
global-script shim and has IndexedDB fidelity gaps).

Scaffolding: `package.json` (`npm test`), `playwright.config.js` (auto-starts
`http-server` on 8731, one worker because tests share a browser-profile
IndexedDB), `tests/fixtures.js` (`harness` fixture resets the DB per test),
`tests/harness.html` (loads app globals without `onload` wiring for unit-level
tests), `tests/smoke.spec.js`, `.github/workflows/tests.yml`, and
`docs/TESTING.md`. No production code changed. Branch protection still needs the
`Tests / playwright` check marked required in repo settings for it to block merges.

**Slice 2:** `tests/dataModels.spec.js` (9 tests: masteryWindowDays clamp,
Account hydration, Quiz.isComplete, DeckListItem mapping and legacy defaults,
CardListItem guard and score rounding) and `tests/helpers.spec.js` (5 tests:
newId length/charset/uniqueness, getRandomNElements distinctness, cap, zero).
`newCardId` is deferred to the IndexedDB integration slice since it depends on
`dbCtx.card.exists`. Mutation-checked: breaking the clamp and the rounding each
produced a failing test.

**Quill vendored (found during slice 2):** the full-app smoke test was flaky
because `index.html` loaded Quill synchronously from `cdn.quilljs.com`. Quill
1.3.6 is now committed under `lib/quill/` and loaded on demand by `loadQuill()`
(`scripts/helpers.js`) from `showCardModal` in `flashcards.js`, so no page makes
an external request and only the card editor downloads it. Verified in the
browser: zero non-localhost requests across Home, Flashcards, and the card editor;
editor renders, saves HTML, and reloads existing content; second open reuses the
loaded script. Policy recorded in `lib/README.md` and `.github/copilot-instructions.md`.

**Slice 3:** `tests/indexedDb.spec.js` (11 tests: schema/stores/version,
account add/exists/byName/update/delete and unique-name constraint,
metadata → `account.current()`, accountDeck list join + account scoping +
delete-leaves-shared-deck + update, card byDeckId filtering/sorting, card CRUD,
`newCardId` collision avoidance) and `tests/state.spec.js` (12 tests: loadSite /
setPage persistence, null account, deck sorting + selection + delete, selected-
decks-have-cards, card load/update/delete sync, selected card persistence, quiz
create from selected decks with cap, create → false with no cards, full
answer-until-complete flow, createNewQuiz closes the open quiz, no-deck error).
Tests run against real IndexedDB in Chromium rather than a fake; `state.spec.js`
stubs `app.initSiteHeader` and `messageCenter` since `StateManager` calls them.
Mutation-checked: removing the `deletedDate` filter and the open-quiz close each
produced exactly one failing test.

**Slice 4:** `tests/importExport.spec.js` (10 tests) drives the real page after
seeding via `dbCtx`. Export: top-level payload keys, filename pattern, account
scoping of decks/quizzes/answers/mastery/settings, unchecked sections export
empty with struck-through preview lines, disabled button when nothing is
selected, preview counts. Import: non-JSON, unrecognized structure, merge
(appends decks, shallow-merges settings), overwrite (replaces both), legacy
`quizzes` key, and export → re-import round-trip. The payload test found that
exported decks contain no cards (`exportData` reads `deck.cards`, which
`DeckListItem` lacks); the assertion pins current behavior with a KNOWN BUG
comment and `PM/0_Backlog/bugfix.export-includes-cards.md` tracks the fix.

Also noted, not changed: `dbCtx.quiz.add` and `questionAnswer.add` read
`stateMgr.account.settings` inside their `onsuccess` handlers; if `stateMgr` is
not initialised the handler throws and the returned promise never settles. Tests
seed those stores with raw requests to avoid it.

Final suite: 50 tests, ~25 s locally, one Chromium worker.

**Found by the first CI run (PR #4):**

- `QuestionAnswer.id` defaults to a millisecond ISO timestamp and is the primary
  key; a tight loop in `state.spec.js` collided on the faster Ubuntu runner. The
  test now assigns distinct ids; the underlying fragility is tracked in
  `PM/0_Backlog/bugfix.question-answer-id-collision.md`.
- **Production bug fixed here:** `indexedDb.js` assigned the global `db` inside
  `onupgradeneeded`, so `ensureDbReady()` could resolve while the version-change
  transaction was still open and the app's first transaction threw
  `InvalidStateError: A version change transaction is running`. Under load this
  made the full-app smoke test fail deterministically; on a slow device it would
  break a first-time user's initial boot. `db` is now published only in
  `onsuccess`. A regression test in `indexedDb.spec.js`, backed by an
  open-request trace in `tests/harness.html`, fails with the old code and passes
  with the fix.
- `tests/fixtures.js` no longer treats a `blocked` `deleteDatabase` as success;
  it waits for `success` (with a 10 s guard) so a lingering connection from the
  previous test cannot leave the next test on a half-deleted database.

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

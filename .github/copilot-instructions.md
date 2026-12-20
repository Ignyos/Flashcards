# Project management workflow

For substantial implementation work, use the repository's task board in `PM/`:

- Read `PM/README.md` and use `PM/TEMPLATE.md` for task records.
- Before starting, find the matching task in `PM/`. If one exists in `0_Backlog/`,
  move it to `1_InProgress/`. If none exists, create a focused task in `0_Backlog/`
  from the template, then move it to `1_InProgress/`. Commit this board change on
  `main` before cutting the task branch so the board stays visible from `main`.
- When implementation is complete and verified, update its acceptance criteria and
  move the task file to `2_Release_Candidate/`.
- Move a task to `3_Done/` only after release or final acceptance.
- Do not create duplicate task records; update the existing matching task instead.

Branches follow the board (see "Branch flow" in `PM/README.md`): cut task branches
from `dev`, merge completed tasks into `dev` as the release queue, and release by
merging `dev` into `main`. Do not open pull requests from task branches directly
into `main`.

Treat multi-file changes, new features, nontrivial bug fixes, and refactors as
substantial. Do not add task records for small one-off edits, questions, reviews, or
exploration-only work unless the user asks. Respect an explicit request not to track
work. This workflow uses local files only; do not create GitHub issues or projects
unless the user requests it.

After any code or documentation changes, always include a suggested commit message in the final
response. Do not create a commit unless the user explicitly requests it.

## Session continuity

- For substantial work tracked in `PM/`, use the active task file as the canonical
  handoff between sessions. Read it and its linked design documents when starting
  or resuming work.
- At meaningful milestones and before ending a session after making progress,
  update a concise `## Progress / Handoff` section in the task file. Record
  completed slices, decisions that affect future work, relevant files or areas,
  validation performed and results, blockers, and one concrete next step.
- Replace stale status instead of appending a session transcript. Link to detailed
  design documents rather than duplicating them, and do not create separate
  session notes unless requested. Skip updates when nothing meaningful changed.
- When updating the handoff, suggest starting a new session only if a substantial
  slice is complete or the current context is large enough that resuming from the
  handoff is likely more efficient. Do not suggest a new session automatically
  with every handoff update.

# Tests

The Playwright suite in `tests/` (see `docs/TESTING.md`) is part of every code
change, not a separate task. Keep it in step with the code:

- New features and pages: add tests covering the new behavior, using the `harness`
  fixture from `tests/fixtures.js` and `/tests/harness.html` for unit-level cases.
- Bug fixes: add a regression test that fails before the fix and passes after it.
- Removed or refactored behavior: update or delete the affected tests in the same
  change; never leave tests skipped or pinned to obsolete behavior without a
  comment and a linked task.
- Run `npm test` before declaring a change complete, and fix or explain any
  failure. A task is not ready for `2_Release_Candidate/` with a red suite.
- Prefer stable `id`s or `data-*` attributes over user-facing text in selectors so
  copy changes do not break tests.

# Third-party libraries

The site is static with no build step and must work offline. Do not add CDN
`<script>` or `<link>` tags. Vendor browser libraries under `lib/<name>/` with their
LICENSE, record them in `lib/README.md`, and load them on demand with `loadAsset()`
from `scripts/helpers.js` (see `loadQuill()`), so only the pages that use a library
download it. When updating a vendored library, follow the steps in `lib/README.md`.

When preparing a release (merging `dev` into `main` or creating a release tag),
check each library listed in `lib/README.md` against its latest upstream release.
If any is behind, report the current and latest versions and suggest a
`chore.update-<name>.md` task in `PM/0_Backlog/` for the upgrade; do not perform
the upgrade as part of the release itself.

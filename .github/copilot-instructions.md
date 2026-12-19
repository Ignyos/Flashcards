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

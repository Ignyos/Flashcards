# Project Management

This folder is the repository's lightweight, file-based task board. Each task is a
Markdown file stored in the folder that matches its current status:

- `0_Backlog/` — planned, not started
- `1_InProgress/` — currently being worked on
- `2_Release_Candidate/` — implementation is complete and verified, pending release
  or final acceptance
- `3_Done/` — released or accepted

## Roadmap

These are planned directions, not a priority order or schedule. The linked backlog
tasks contain the details and acceptance criteria.

- [Group decks under optional subjects](./2_Release_Candidate/feature.deck-subject-groups.md) (scoping; design in [docs/SUBJECT_GROUPS_DESIGN.md](../docs/SUBJECT_GROUPS_DESIGN.md))
  - [Implement subject groups: model and Flashcards page](./2_Release_Candidate/feature.subject-groups-core.md)
  - [Carry subjects through import and export](./0_Backlog/feature.subject-groups-import.md)
- [Move Import/Export to a dedicated page](./2_Release_Candidate/feature.dedicated-import-export-page.md)
- [Persist imported data to IndexedDB](./2_Release_Candidate/feature.import-persistence.md)
- [Add a bring-your-own AI deck-generation workflow](./0_Backlog/feature.bring-your-own-ai-deck-generation.md)
- [Add automated unit and integration tests](./2_Release_Candidate/chore.automated-testing.md)

The AI workflow should align with the Import/Export format and the subject-grouping
design so generated decks and sets can be imported consistently. Import persistence
and subject-groups-import are prerequisites for the AI workflow; the format is
documented in [docs/IMPORT_EXPORT_FORMAT.md](../docs/IMPORT_EXPORT_FORMAT.md).

## Tracking a task

1. Copy `TEMPLATE.md` into `0_Backlog/`.
2. Name the file `<type>.<short-kebab-case-title>.md`, for example
   `feature.export-progress.md` or `chore.refactor-workflow.md`. Use a type such as
   `feature`, `bugfix`, `chore`, or `docs`.
3. Fill in the goal and acceptance criteria. Link a GitHub issue or pull request
   when one exists.
4. Move the file to `1_InProgress/` when work starts.
5. After implementation is complete and verified, move it to
   `2_Release_Candidate/`.
6. Move it to `3_Done/` after release or final acceptance.

The folder is the source of truth for status; move the task file rather than
maintaining a separate status field. Keep completed tasks for a searchable history.

## Branch flow

Branches mirror the board so several completed tasks can be released together:

| Branch | Board status | Purpose |
| --- | --- | --- |
| `feature/*`, `bugfix/*`, `chore/*`, `docs/*` | `1_InProgress/` | One branch per task, cut from `dev`. |
| `dev` | `2_Release_Candidate/` | Release queue. Task branches merge here when complete and verified. |
| `main` | `3_Done/` | Deployed site (GitHub Pages). Only `dev` merges into `main`. |

1. Start a task: on `main`, commit the board change (new task record and/or the
   move to `1_InProgress/`), then sync `dev` with `main` and cut the task branch
   from `dev`. This keeps the board visible from `main` even if the branch stalls.
2. Finish a task: move the task file to `2_Release_Candidate/` in the same change,
   then open a pull request from the task branch into `dev`.
3. Release: when the queued tasks in `dev` are ready to ship, open a pull request
   from `dev` into `main`. Move the released task files to `3_Done/` as part of
   that release.
4. After a release, make sure `dev` contains `main` (fast-forward or merge) before
   cutting new task branches.

Board-only edits (adding, moving, or editing task records and the roadmap) should
land on `main` rather than live only in a task branch. If a working branch is
carrying board changes that have not reached `dev` or `main`, bring them over.

Hotfixes that cannot wait for the queue may branch from `main`; merge them into
`main` and then back into `dev`.

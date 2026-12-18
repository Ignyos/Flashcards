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

- [Group decks under optional subjects](./0_Backlog/feature.deck-subject-groups.md)
- [Move Import/Export to a dedicated page](./1_InProgress/feature.dedicated-import-export-page.md)
- [Add a bring-your-own AI deck-generation workflow](./0_Backlog/feature.bring-your-own-ai-deck-generation.md)

The AI workflow should align with the Import/Export format and the subject-grouping
design so generated decks and sets can be imported consistently.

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

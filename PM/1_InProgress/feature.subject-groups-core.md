# Implementing subject groups: data model and Flashcards page

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Let a student optionally file decks under flat, shared subjects and see them
grouped on the Flashcards page, exactly as specified in
`docs/SUBJECT_GROUPS_DESIGN.md`. A student who never uses subjects sees no change.

## Acceptance criteria

### Data model

- [ ] `Subject` class in `scripts/dataModels.js` (`id`, `name`, `created`).
      `Deck` gains `subjectId` defaulting to `null`; `AccountSettings` gains
      `subjectStates` defaulting to `{}`.
- [ ] IndexedDB version 4 → 5: `onupgradeneeded` creates the `subject` store with
      a case-insensitive-unique `name` index (store the name as entered and a
      lowercased `nameKey` for the index, or equivalent). No existing rows are
      rewritten; existing decks load with `subjectId === null`.
- [ ] `dbCtx.subject` with `all()`, `get(id)`, `byName(name)` (case-insensitive),
      `add(subject)`, `rename(id, name)`, and `delete(id)`. `delete` also sets
      `subjectId = null` on every deck referencing it, in one transaction.
- [ ] `dbCtx.deck.update` persists `subjectId`. `DeckListItem` exposes `subjectId`.
- [ ] `DB_VERSION` is 5 and the migration test in `tests/indexedDb.spec.js` covers
      4 → 5 (store created, existing decks untouched and readable).

### Deck modal

- [ ] The deck create/edit modal has a `Subject` select: `(none)` first and
      default, existing subjects sorted by name, then `+ New subject…` which
      reveals an inline text input.
- [ ] Saving with a new subject name creates it, reusing an existing subject with
      the same name case-insensitively. Saving with `(none)` ungroups the deck.
- [ ] A deck created or edited without touching the select has no subject. Nothing
      in the modal is required beyond the title, as today.

### Flashcards page

- [ ] Ungrouped decks render first with no header, alphabetical, identical to the
      current list. Subject groups follow, subjects alphabetical, decks within a
      group alphabetical.
- [ ] A subject header is rendered only if the current student has at least one
      linked deck with that `subjectId`.
- [ ] Each header has a chevron (collapse/expand, state stored per student in
      `AccountSettings.subjectStates[subjectId].expanded`, default expanded), a
      tri-state checkbox that reflects and sets selection of all decks in the
      group, an inline rename control, and a delete control.
- [ ] Rename refuses a duplicate name (case-insensitive) with a message. Delete
      confirms via `app.choose`, then removes the subject and ungroups its decks
      for every student; no deck is deleted.
- [ ] Clicking a deck row, the selected deck's edit/delete controls, and the
      Quiz Me! button behave exactly as before.
- [ ] Layout holds at mobile width (≤ 768px).

### Tests

- [ ] `tests/dataModels.spec.js`: `Subject` defaults; `Deck.subjectId` defaults to
      `null` for legacy data.
- [ ] `tests/indexedDb.spec.js`: `dbCtx.subject` CRUD, case-insensitive uniqueness,
      delete ungroups decks, 4 → 5 migration.
- [ ] `tests/flashcards.spec.js` (new): a student with no subjects sees the
      unchanged flat list; grouping order and visibility rule with two students
      sharing one subject; header checkbox tri-state and toggle; collapse state
      persists across reload; rename and duplicate refusal; delete ungroups;
      deck modal create-with-new-subject, assign existing, and set back to none.
- [ ] `npm test` green.

### Docs

- [ ] `docs/SUBJECT_GROUPS_DESIGN.md` updated if any decision changes during
      implementation; README feature list mentions optional subjects.

## Notes

Design: `docs/SUBJECT_GROUPS_DESIGN.md`. Scoped by `feature.deck-subject-groups`.

Suggested slices, each leaving the suite green:

1. Model, migration, `dbCtx.subject`, tests.
2. Deck modal select with inline create.
3. Flashcards list grouping, header controls, collapse persistence, page tests.

Import/export support is a separate task (`feature.subject-groups-import`) that
depends on this one. Custom Quiz and Stats grouping is a later follow-up.

## Progress / Handoff

- **Current state:** Promoted to In Progress on `feature/subject-groups-core`;
  feature implementation has not started.
- **Completed:** Scope and design are documented in `docs/SUBJECT_GROUPS_DESIGN.md`.
- **Validation:** No implementation tests run yet.
- **Next step:** Start slice 1: implement the model, migration, subject database
  APIs, and focused model/IndexedDB tests; then run `npm test`.

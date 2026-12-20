# Deck subject groups: design

Decisions for grouping decks under optional subjects. Produced by
`PM/.../feature.deck-subject-groups.md`; implemented by
`feature.subject-groups-core` and `feature.subject-groups-import`.

## Principles

- **Discoverable, never required.** A student who never touches subjects sees
  exactly what they see today. No prompt, no empty headers, no new required step.
- **Decks stay first-class.** Every existing flow (create, edit, delete, select for
  quiz, cards, stats) works unchanged on a deck with no subject.
- **One optional subject per deck, flat, shared.** A deck belongs to zero or one
  subject. Subjects do not nest. The subject is a property of the deck row, so
  students who share a deck see it under the same subject.

## Data model

New store `subject` (IndexedDB version 5):

```js
class Subject {
   id          // newId(6), primary key
   name        // string, required, trimmed; unique case-insensitively (index "name")
   created     // ISO string
}
```

`Deck` gains one optional field:

```js
class Deck {
   id, title, deletedDate,
   subjectId   // string | null, default null
}
```

No index on `deck.subjectId`; deck counts are small and the list is already loaded
per student. No change to `AccountDeck`, `Card`, `Quiz`, `QuestionAnswer`, or
`Account`.

**Migration (4 → 5):** create the `subject` store. Existing `deck` rows have no
`subjectId`; the `Deck` constructor defaults it to `null`, so no row rewrite is
needed. This is additive and reversible.

## Visibility rule

A subject header is shown to a student **only if that student has at least one
linked deck with that `subjectId`**. Subjects used only by other students are not
listed for this student. This is what keeps the Flashcards page identical for a
student who never groups anything, even on a shared device where another student
has.

The subject dropdown in the deck modal lists **all** subjects on the device, so a
student can file a deck under a subject another student created.

## User flows

### Assigning a subject (the only entry point)

In the existing deck create/edit modal, add a `Subject` select below the title:

- Default option `(none)`. Selected for every new deck and every existing deck
  with no subject.
- One option per existing subject, sorted by name.
- Last option `+ New subject…`. Choosing it reveals an inline text input; on save,
  the subject is created (or an existing one with the same name, case-insensitive,
  is reused) and the deck filed under it.

Saving the modal with `(none)` on a deck that had a subject moves it back to
ungrouped. There is no other assignment UI in the first release (no drag and
drop, no management page).

### Flashcards page deck list

Rendering order:

1. Ungrouped decks, alphabetical, exactly as today, **no header**.
2. One group per visible subject (see Visibility rule), subjects alphabetical,
   decks within a group alphabetical.

A subject group is:

```
▸ Biology                               [☐]   ✎  🗑
    ☐ Cell Structure
    ☐ Genetics
```

- **Chevron** collapses/expands. State is per student and per subject, stored in
  `AccountSettings.subjectStates[subjectId] = { expanded: boolean }` (mirrors the
  existing `settingsSectionStates` pattern). Default expanded.
- **Header checkbox** is a convenience over the deck checkboxes: checked when all
  the group's decks are selected, unchecked when none, indeterminate otherwise.
  Toggling it sets every deck in the group. The quiz model is unchanged; the
  header has no state of its own.
- **Rename (✎)** switches the header to an inline input, like deck rows. Renaming
  to a name that already exists (case-insensitive) is refused with a message.
- **Delete (🗑)** asks for confirmation via `app.choose`, then deletes the subject
  row and sets `subjectId = null` on every deck that referenced it (for all
  students). Decks are not deleted.
- Clicking a deck row behaves exactly as today. The currently selected deck's
  edit/delete controls are unchanged.

Empty state: unchanged ("Add a deck to get started.").

### Custom Quiz and Stats pages

Out of scope for the first release; they keep their flat per-deck lists. Tracked
as a follow-up so the visual language is defined once here and reused.

## Import / Export

Both file kinds already reserve the fields.

**Decks file (`kind: "decks"`)** — export writes:

```json
"subjects": [ { "id": "s1", "name": "Biology" } ],
"decks":    [ { "deckId": "…", "title": "…", "subjectId": "s1", "cards": [ … ] } ]
```

Only subjects referenced by an exported deck are included. Import:

- For each `subjects[]` entry referenced by at least one deck, find an existing
  subject by **name** (case-insensitive) or create one. Match by name, not id, so
  two devices that each created "Biology" independently do not end up with two.
- File each imported deck under the resolved subject; `subjectId: null` or an
  unknown id leaves the deck ungrouped.
- On **Replace** of an existing deck, the deck's subject is updated from the file.
  On **Skip**, nothing changes.
- Validation: `subjects[]` entries must have string `id` and non-empty `name`;
  duplicate names in one file are an error. A deck `subjectId` that does not match
  any `subjects[]` entry is a validation error (the file is inconsistent).

**Full backup (`kind: "full-backup"`)** — gains a `subjects` array (raw store
dump). Restore clears and writes it with the other stores. `schemaVersion` becomes
5; files at 4 pass through a migration rung that adds `subjects: []`.

## Minimal hand-made deck file with subjects

```json
{
  "kind": "decks",
  "subjects": [ { "id": "sci", "name": "Science" } ],
  "decks": [
    { "deckId": "d1", "title": "Cells", "subjectId": "sci", "cards": [ … ] },
    { "deckId": "d2", "title": "Atoms", "subjectId": "sci", "cards": [ … ] },
    { "deckId": "d3", "title": "Loose deck", "cards": [ … ] }
  ]
}
```

This is the shape the AI deck-generation prompt should produce for "a set of
related decks".

## Out of scope (recorded, not planned)

- Nested subjects.
- Multiple subjects per deck (tags).
- Per-student filing of a shared deck.
- Subject-scoped quizzes as a concept distinct from deck selection.
- A subject management page.
- Grouping on Custom Quiz and Stats (follow-up task).

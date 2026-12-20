# Adding subject groups for decks

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Scope a new subject tier that groups decks under broader subjects, including the
user experience and database changes needed before implementation.

## Acceptance criteria

- [x] Define discoverable, optional user flows for creating subjects and assigning
      or moving decks between them, following the existing discovery-not-training
      principle.
- [x] Ensure users can continue to create and use standalone decks without creating
      a subject or being prompted to group decks.
- [x] Decide the subject-to-deck relationship and document its IndexedDB data
      model and migration requirements; existing decks must remain usable without
      being assigned to a subject.
- [x] Assess compatibility with existing decks and relevant import/export flows.
- [x] Record design decisions and open questions as implementation-ready acceptance
      criteria.

## Notes

**Output:** `docs/SUBJECT_GROUPS_DESIGN.md` (the design) and two backlog tasks:
`feature.subject-groups-core` (model, migration, deck modal, Flashcards page) and
`feature.subject-groups-import` (export fields, import resolution, v4 → v5 rung;
depends on core).

**Decisions (agreed):**

| Question | Decision |
| --- | --- |
| Relationship | One optional subject per deck (folder model, not tags). |
| Ownership | Shared: `subjectId` lives on the `Deck` row, not `AccountDeck`. |
| Nesting | Flat, one level. |
| Quizzes | Unchanged. Subject header checkbox is a convenience that sets its decks' selection. |
| Surfaces | Flashcards page first. Custom Quiz and Stats are a follow-up. |
| Assignment | Subject select in the existing deck modal: `(none)` default, existing subjects, `+ New subject…` inline. No other assignment UI. |
| Ungrouped decks | Listed first, no header, exactly as today. |
| Groups | Collapsible; state per student in `AccountSettings.subjectStates`. |
| Delete subject | Ungroups its decks for all students; decks are not deleted. |
| Import | Creates missing subjects by name (case-insensitive) and files decks under them. |
| Rename / delete | Inline on the subject header, like deck rows. |
| Visibility | A header is shown to a student only if they have a linked deck under it; the modal's dropdown lists all subjects on the device. This resolves the shared-vs-invisible tension. |

**Out of scope, recorded:** nesting, tags, per-student filing, subject-scoped
quizzes, a management page, grouping on Custom Quiz and Stats.

This task is for scoping the feature; implementation is tracked by the two tasks
above.

Subject grouping should be discoverable but never required. The data model should
likewise allow decks to exist without a subject.

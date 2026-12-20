# Adding subject groups for decks

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Scope a new subject tier that groups decks under broader subjects, including the
user experience and database changes needed before implementation.

## Acceptance criteria

- [ ] Define discoverable, optional user flows for creating subjects and assigning
      or moving decks between them, following the existing discovery-not-training
      principle.
- [ ] Ensure users can continue to create and use standalone decks without creating
      a subject or being prompted to group decks.
- [ ] Decide the subject-to-deck relationship and document its IndexedDB data
      model and migration requirements; existing decks must remain usable without
      being assigned to a subject.
- [ ] Assess compatibility with existing decks and relevant import/export flows.
- [ ] Record design decisions and open questions as implementation-ready acceptance
      criteria.

## Notes

This task is for scoping the feature; implementation can be tracked separately if
the scope calls for it.

Subject grouping should be discoverable but never required. The data model should
likewise allow decks to exist without a subject.

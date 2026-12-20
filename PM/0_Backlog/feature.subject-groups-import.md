# Carrying subjects through import and export

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Populate the reserved `subjects` / `subjectId` fields in both export kinds and
honor them on import, as specified in `docs/SUBJECT_GROUPS_DESIGN.md`, so a set of
related decks keeps its grouping when shared or restored.

Depends on `feature.subject-groups-core`.

## Acceptance criteria

### Export

- [ ] `dbCtx.exporter.decks()` writes `subjects: [{ id, name }]` containing only
      subjects referenced by an exported deck, and each deck's `subjectId` (or
      `null`).
- [ ] `dbCtx.exporter.fullBackup()` includes a raw `subjects` store dump.
- [ ] `schemaVersion` is 5 in both kinds.

### Import: decks file

- [ ] Validation: `subjects[]` entries need a string `id` and non-empty `name`;
      duplicate names (case-insensitive) within the file are an error; a deck
      `subjectId` that matches no `subjects[]` entry is an error. `subjects` may be
      omitted entirely.
- [ ] For each referenced subject, resolve by **name** (case-insensitive) to an
      existing subject or create one. Imported decks are filed under the resolved
      subject; `null` leaves them ungrouped.
- [ ] On **Replace** of an existing deck, its subject is updated from the file. On
      **Skip**, nothing changes.
- [ ] Success feedback mentions subjects created, e.g.
      "Imported 3 decks, 42 cards. Created 1 subject."

### Import: full backup

- [ ] `restoreFullBackup` clears and writes the `subjects` store with the others,
      in the same transaction.
- [ ] A version-4 backup (no `subjects` key) passes through a migration rung that
      adds `subjects: []`, and `decks` rows without `subjectId` restore as
      ungrouped. First real rung in `importer.migrate`.

### Tests and docs

- [ ] `tests/importer.spec.js`: subject validation cases; name-based resolution
      (existing reused, missing created, case-insensitive); Replace updates
      subject, Skip does not; v4 backup migrates.
- [ ] `tests/importExport.spec.js`: decks-only export includes only referenced
      subjects; round trip of a grouped deck set into a fresh student preserves
      grouping; full-backup round trip preserves subjects.
- [ ] `docs/IMPORT_EXPORT_FORMAT.md`: remove "reserved" wording, document the
      subject fields, the name-matching rule, and the v4 → v5 rung.
- [ ] `npm test` green.

## Notes

Design: `docs/SUBJECT_GROUPS_DESIGN.md` ("Import / Export" section).

Match by name rather than id on import because two devices that each created
"Biology" independently must not end up with two Biology subjects after sharing a
deck file.

This is the shape the AI deck-generation prompt targets for "a set of related
decks": see the minimal example in the design doc.

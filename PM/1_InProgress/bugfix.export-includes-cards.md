# Export omits card content from decks

**Type:** bugfix  
**Owner:**  
**Related issue/PR:**  

## Goal

Make the Import / Export page's export include each deck's cards so an exported
file is a usable backup and can be re-imported with its content.

## Acceptance criteria

- [ ] Each entry in the exported `decks` array includes a `cards` array containing
      that deck's live (non-deleted) cards with `id`, `shortPhrase`, `phrase`, and
      `answer`.
- [ ] The export preview's card count matches the number of cards actually written
      to the file.
- [ ] Update the pinned assertion in `tests/importExport.spec.js` ("KNOWN BUG"
      comment) to assert cards are present, and add a case covering a deck with a
      soft-deleted card.
- [ ] Document the resulting deck/card shape in the export format notes so the
      import-persistence and AI deck-generation tasks can rely on it.

## Notes

Found by the export payload test added in `chore.automated-testing`.
`exportData()` in `pages/importExport/importExport.js` maps `deck.cards`, but
`stateMgr.decks` holds `DeckListItem` objects, which have no `cards` property.
`JSON.stringify` drops the `undefined`, so exported decks contain only `deckId` and
`title`. The fix is to load cards per deck via `dbCtx.card.byDeckId(deck.deckId)`
(which already filters soft-deleted cards), the same call the preview uses for its
count.

Coordinate with the import-persistence work: once cards are exported, import should
write them to IndexedDB rather than only to in-memory state.

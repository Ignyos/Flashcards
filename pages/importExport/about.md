## Import / Export Roadmap Checklist

File format: see [docs/IMPORT_EXPORT_FORMAT.md](../../docs/IMPORT_EXPORT_FORMAT.md).

### Export Features
- [x] Include app version and schema version in exported data
- [x] Two export kinds: full backup (every student) and decks only (chosen decks, no student data)
- [x] Show progress indicator or confirmation on export completion
- [x] Offer data preview before export (counts of decks, cards, quizzes, etc.)

### Import Features
- [ ] Allow user to select and upload a previously exported JSON file
- [ ] Validate file format and contents (decks, quiz history, mastery data, settings)
- [ ] Prompt user to merge or overwrite imported data with current account data
- [ ] Show a success or error message after import
- [ ] Warn user if file is incompatible or invalid
- [ ] Security warning for importing data from untrusted sources

### General UX
- [ ] Add import/export history log
- [ ] Add security warning for imports

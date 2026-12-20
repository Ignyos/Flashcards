## Import / Export Roadmap Checklist

File format: see [docs/IMPORT_EXPORT_FORMAT.md](../../docs/IMPORT_EXPORT_FORMAT.md).

### Export Features
- [x] Include app version and schema version in exported data
- [x] Two export kinds: full backup (every student) and decks only (chosen decks, no student data)
- [x] Show progress indicator or confirmation on export completion
- [x] Offer data preview before export (counts of decks, cards, quizzes, etc.)

### Import Features
- [x] Allow user to select and upload a previously exported JSON file
- [x] Validate file format and contents before writing; reject the whole file on any invalid record
- [x] Full backup restores by replacing all data after confirmation; decks file adds to the current student with per-deck Replace / Skip
- [x] Show a success or error message after import
- [x] Warn user if file is incompatible or invalid (including files from a newer app version)
- [ ] Security warning for importing data from untrusted sources

### General UX
- [ ] Add import/export history log
- [ ] Add security warning for imports

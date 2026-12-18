# Moving Import/Export to a dedicated page

**Type:** feature  
**Owner:**  
**Related issue/PR:**  

## Goal

Move the Import/Export tools out of the Settings page into a dedicated page that
users can open from the main menu.

## Acceptance criteria

- [x] Add a dedicated Import/Export page and expose it as an option in the main
      menu.
- [x] Preserve the existing import and export behavior, including validation,
      confirmations, and error handling.
- [x] Remove the Import/Export section from Settings so the tools are not duplicated.
- [x] Ensure the new page works with the app's existing navigation and responsive
      layout.

## Notes

Implemented on branch `feature/dedicated-import-export-page`.

- New page lives in `pages/importExport/` (`importExport.js`, `importExport.css`),
  registered as `pages.IMPORT_EXPORT` in `scripts/state.js` and in the page
  version map in `scripts/app.js`. The main menu item sits directly under
  Settings and follows the same enable/disable rules.
- Export options, preview, download, and the import validation / merge-vs-overwrite
  confirm flow were moved verbatim from Settings; inline styles were replaced with
  page CSS classes. Import still only updates in-memory state (pre-existing
  behavior, not persisted to IndexedDB) — tracked separately in
  `pages/importExport/about.md`.
- Settings no longer has an `import-export` collapsible section; the default
  `settingsSectionStates` entry was removed. Existing accounts with the stale key
  are unaffected.
- Verified manually in the browser: menu item renders disabled without an account
  and marks current page; page loads its own CSS; export produces the JSON
  download and info messages; invalid JSON, unrecognized structure, and a valid
  merge import all show the expected feedback; layout stacks correctly at 390px.

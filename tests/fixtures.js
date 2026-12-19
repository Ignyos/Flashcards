// @ts-check
const base = require('@playwright/test')

const DB_NAME = 'ignyos.flashcards'

/**
 * Deletes the app's IndexedDB database so every test starts from a clean slate.
 * Must run on a page from the app origin before any app script opens the DB.
 *
 * A previous test's page may still hold a connection for a moment after
 * navigation; in that case deleteDatabase fires `blocked` first and then
 * `success` once the connection closes. Only `success` means the database is
 * gone, so wait for it rather than treating `blocked` as done, otherwise the
 * next page's `indexedDB.open` stalls behind the pending delete.
 * @param {import('@playwright/test').Page} page
 */
async function resetDatabase(page) {
   await page.goto('/tests/blank.html')
   await page.evaluate((name) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`deleteDatabase(${name}) did not complete in 10 s`)), 10_000)
      const req = indexedDB.deleteDatabase(name)
      req.onsuccess = () => { clearTimeout(timer); resolve(undefined) }
      req.onerror = () => { clearTimeout(timer); reject(req.error) }
   }), DB_NAME)
}

const test = base.test.extend({
   /**
    * A page on the app origin with a fresh IndexedDB. Use `harness.goto('/')`
    * for full-app integration tests or `harness.goto('/tests/harness.html')`
    * for unit-level tests against the global classes.
    */
   harness: async ({ page }, use) => {
      await resetDatabase(page)
      await use(page)
   }
})

module.exports = { test, expect: base.expect, resetDatabase, DB_NAME }

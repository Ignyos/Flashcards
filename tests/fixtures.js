// @ts-check
const base = require('@playwright/test')

const DB_NAME = 'ignyos.flashcards'

/**
 * Deletes the app's IndexedDB database so every test starts from a clean slate.
 * Must run on a page from the app origin before any app script opens the DB.
 * @param {import('@playwright/test').Page} page
 */
async function resetDatabase(page) {
   await page.goto('/tests/blank.html')
   await page.evaluate((name) => new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(name)
      req.onsuccess = () => resolve(undefined)
      req.onerror = () => reject(req.error)
      req.onblocked = () => resolve(undefined)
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

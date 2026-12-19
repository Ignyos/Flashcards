// @ts-check
// Smoke tests that prove the two test styles are wired up. Real coverage for
// data models, IndexedDB/state, and Import / Export lives in dedicated files.
const { test, expect } = require('./fixtures')

test.describe('harness page (unit-level)', () => {
   test('loads the global scripts and opens the database', async ({ harness }) => {
      await harness.goto('/tests/harness.html')
      await harness.evaluate(() => window.harnessReady)

      const result = await harness.evaluate(() => ({
         hasNewId: typeof newId === 'function',
         hasAccount: typeof Account === 'function',
         hasDbCtx: typeof dbCtx === 'object',
         pages: Object.keys(pages).length
      }))

      expect(result.hasNewId).toBe(true)
      expect(result.hasAccount).toBe(true)
      expect(result.hasDbCtx).toBe(true)
      expect(result.pages).toBeGreaterThan(0)
   })
})

test.describe('full app (integration)', () => {
   test('boots to the home page with no account selected', async ({ harness }) => {
      await harness.goto('/')
      await expect(harness.locator('#site-header')).toBeVisible()
      await expect(harness.locator('#page')).toBeVisible()
      await expect(harness.locator('.acct-name')).toHaveText('')
   })
})

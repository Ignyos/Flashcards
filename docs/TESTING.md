# Tests

The app is a static site with no build step: scripts are plain `<script>` tags that
share globals such as `stateMgr`, `dbCtx`, `page`, and `messageCenter`. Because of
that, the test suite runs in a real browser with [Playwright Test](https://playwright.dev/)
instead of a Node test runner. Nothing in `package.json` is needed to deploy the
site; it exists only for the tests.

## Running

```powershell
npm install                       # once
npx playwright install chromium   # once, downloads the browser
npm test                          # run everything
npm run test:headed               # watch the browser
npm run test:ui                   # Playwright's interactive UI
npx playwright test tests/smoke.spec.js   # a single file
```

`playwright.config.js` starts `http-server` on port 8731 automatically. If you
already have a server on that port (for example `npm run serve`), Playwright reuses
it.

## Two test styles

Both styles use the `harness` fixture from `tests/fixtures.js`, which deletes the
`ignyos.flashcards` IndexedDB database before each test so tests never share state.

**Unit-level** — navigate to `/tests/harness.html`. It loads the app scripts in the
same order as `index.html` but without the `window.onload` wiring, so you can call
classes and helpers directly:

```js
const { test, expect } = require('./fixtures')

test('masteryWindowDays is clamped to reviewCycleDays', async ({ harness }) => {
   await harness.goto('/tests/harness.html')
   const days = await harness.evaluate(() =>
      new AccountSettings({ reviewCycleDays: 10, masteryWindowDays: 30 }).masteryWindowDays)
   expect(days).toBe(10)
})
```

**Integration** — navigate to `/` and drive the real UI, or call `stateMgr` /
`dbCtx` inside `harness.evaluate()` after the app has booted:

```js
test('creating a student shows the name in the header', async ({ harness }) => {
   await harness.goto('/')
   await harness.click('#menu-button')
   await harness.click('#main-menu li:has-text("New Student")')
   await harness.fill('#modal-input', 'Tester')
   await harness.click('.modal-btn.ok')
   await expect(harness.locator('.acct-name')).toHaveText('Tester')
})
```

Return plain data from `evaluate()` and assert in the test; assertions inside the
browser context produce poor failure messages.

## Adding tests for a new page

1. Create `tests/<pageName>.spec.js` and import `{ test, expect }` from
   `./fixtures`.
2. Seed state through the UI or via `harness.evaluate(() => dbCtx…)`, then
   navigate to the page with the main menu or `stateMgr.setPage(pages.X)` followed
   by `app.route()`.
3. Prefer `data-*` attributes or stable `id`s over text selectors when the page's
   copy is likely to change.
4. Keep tests independent; never rely on data left by a previous test.

## Continuous integration

`.github/workflows/tests.yml` runs the suite on pushes and pull requests targeting
`dev` and `main`. A failing run blocks the merge once branch protection requires
the `Tests / playwright` check. On failure the Playwright report and traces are
uploaded as a workflow artifact.

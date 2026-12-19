// @ts-check
const { defineConfig, devices } = require('@playwright/test')

const PORT = 8731

module.exports = defineConfig({
   testDir: './tests',
   fullyParallel: false, // tests share one browser-profile IndexedDB per worker
   workers: 1,
   forbidOnly: !!process.env.CI,
   retries: process.env.CI ? 1 : 0,
   reporter: process.env.CI ? [['github'], ['list']] : 'list',
   // First app boot in a cold browser fetches Quill from a CDN and then waits
   // 500 ms by design before rendering, so give assertions more than the default 5 s.
   expect: { timeout: 10_000 },
   use: {
      baseURL: `http://localhost:${PORT}/`,
      trace: 'on-first-retry',
      ...devices['Desktop Chrome']
   },
   webServer: {
      command: `npx http-server . -p ${PORT} -c-1 --silent`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000
   }
})

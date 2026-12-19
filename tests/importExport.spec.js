// @ts-check
// Integration tests for the Import / Export page. These lock down the export
// payload shape and the import validation / merge / overwrite behavior so later
// work (import persistence, subject grouping, AI deck generation) has a contract.
const { test, expect } = require('./fixtures')

/**
 * Seeds an account with two decks (one selected), cards, a completed quiz with
 * answers, and a mastered card; then boots the app on the Import / Export page.
 * @param {import('@playwright/test').Page} harness
 */
async function seedAndOpenPage(harness) {
   await harness.goto('/tests/harness.html')
   await harness.evaluate(() => window.harnessReady)
   const ids = await harness.evaluate(async () => {
      const acct = new Account({ name: 'Exporter' })
      acct.state.currentPage = pages.IMPORT_EXPORT
      acct.settings.reviewCycleDays = 14
      await dbCtx.account.add(acct)
      await dbCtx.metadata.setSelectedAccountId(acct.id)

      const deckA = new Deck({ title: 'Alpha' })
      const deckB = new Deck({ title: 'Beta' })
      await dbCtx.deck.add(deckA)
      await dbCtx.deck.add(deckB)
      await dbCtx.accountDeck.add(new AccountDeck({ accountId: acct.id, deckId: deckA.id, isSelected: true, masteredCardIds: ['a1'] }))
      await dbCtx.accountDeck.add(new AccountDeck({ accountId: acct.id, deckId: deckB.id }))

      await dbCtx.card.add(new Card({ id: 'a1', deckId: deckA.id, shortPhrase: 'A1', phrase: '<p>A1?</p>', answer: '<p>a1</p>' }))
      await dbCtx.card.add(new Card({ id: 'a2', deckId: deckA.id, shortPhrase: 'A2', phrase: '<p>A2?</p>', answer: '<p>a2</p>' }))
      await dbCtx.card.add(new Card({ id: 'b1', deckId: deckB.id, shortPhrase: 'B1', phrase: '<p>B1?</p>', answer: '<p>b1</p>' }))
      // Soft-deleted card: must be excluded from both the preview count and the export.
      await dbCtx.card.add(new Card({ id: 'b2', deckId: deckB.id, shortPhrase: 'B2', phrase: '<p>gone</p>', answer: '<p>gone</p>', deletedDate: new Date().toISOString() }))

      const quiz = new Quiz({ accountId: acct.id, allDeckIds: [deckA.id], allCardIds: ['a1', 'a2'], answeredCardIds: ['a1', 'a2'], completeDate: new Date().toISOString() })
      await dbCtx.quiz.add(quiz)
      await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: quiz.id, cardId: 'a1', answeredCorrectly: true }))
      await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: quiz.id, cardId: 'a2', answeredCorrectly: false }))
      return { accountId: acct.id, deckA: deckA.id, deckB: deckB.id, quizId: quiz.id }
   })

   await harness.goto('/')
   await expect(harness.locator('#page h1')).toHaveText('Import / Export')
   await expect(harness.locator('#export-preview')).toContainText('Decks: 2')
   return ids
}

/** Clicks Export and returns the parsed JSON plus the download filename. */
async function captureExport(harness) {
   await harness.evaluate(() => {
      window.__export = null
      const origClick = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () {
         if (this.download) {
            window.__export = { filename: this.download, href: this.href }
            return
         }
         origClick.call(this)
      }
   })
   await harness.click('#export-data')
   await harness.waitForFunction(() => window.__export !== null)
   return harness.evaluate(async () => {
      const text = await (await fetch(window.__export.href)).text()
      return { filename: window.__export.filename, data: JSON.parse(text) }
   })
}

/** Feeds a JSON string through the page's import pipeline and returns the feedback. */
async function importJson(harness, json, { confirmResult = false } = {}) {
   return harness.evaluate(async ({ json, confirmResult }) => {
      const origConfirm = window.confirm
      let asked = false
      window.confirm = () => { asked = true; return confirmResult }
      try {
         await new Promise(resolve => {
            page.importFile(new File([json], 'import.json', { type: 'application/json' }))
            setTimeout(resolve, 150)
         })
      } finally {
         window.confirm = origConfirm
      }
      const fb = document.getElementById('import-feedback')
      return { text: fb.innerText, cls: fb.className, confirmAsked: asked }
   }, { json, confirmResult })
}

test.describe('export', () => {
   test('payload has the documented top-level shape and account-scoped contents', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const { filename, data } = await captureExport(harness)

      expect(filename).toMatch(/^flashcards-data-Exporter-\d{4}-\d{2}-\d{2}\.json$/)
      expect(Object.keys(data).sort()).toEqual(
         ['accountName', 'decks', 'exportDate', 'masteryData', 'questionAnswers', 'quizHistory', 'settings'])
      expect(data.accountName).toBe('Exporter')
      expect(new Date(data.exportDate).toString()).not.toBe('Invalid Date')

      expect(data.decks.map(d => d.title).sort()).toEqual(['Alpha', 'Beta'])
      expect(data.decks.map(d => d.deckId).sort()).toEqual([ids.deckA, ids.deckB].sort())
      for (const deck of data.decks) expect(Object.keys(deck).sort()).toEqual(['cards', 'deckId', 'title'])

      const alpha = data.decks.find(d => d.deckId === ids.deckA)
      expect(alpha.cards.map(c => c.id).sort()).toEqual(['a1', 'a2'])
      expect(alpha.cards.find(c => c.id === 'a1')).toEqual({ id: 'a1', shortPhrase: 'A1', phrase: '<p>A1?</p>', answer: '<p>a1</p>' })
      const beta = data.decks.find(d => d.deckId === ids.deckB)
      expect(beta.cards.map(c => c.id)).toEqual(['b1']) // b2 is soft-deleted
      // Total exported cards must match the preview's "Cards:" count.
      const exportedCards = data.decks.reduce((n, d) => n + d.cards.length, 0)
      await expect(harness.locator('#export-preview')).toContainText(`Cards: ${exportedCards}`)

      expect(data.quizHistory).toHaveLength(1)
      expect(data.quizHistory[0].id).toBe(ids.quizId)
      expect(data.questionAnswers).toHaveLength(2)
      expect(data.questionAnswers.map(q => q.cardId).sort()).toEqual(['a1', 'a2'])

      const alphaMastery = data.masteryData.find(m => m.deckId === ids.deckA)
      expect(alphaMastery).toEqual({ deckId: ids.deckA, deckTitle: 'Alpha', masteredCardIds: ['a1'] })

      expect(data.settings.reviewCycleDays).toBe(14)
   })

   test('unchecked sections are exported empty and the preview strikes them through', async ({ harness }) => {
      await seedAndOpenPage(harness)
      await harness.uncheck('#export-quiz-history')
      await harness.uncheck('#export-settings')
      await expect(harness.locator('.preview-line.excluded')).toHaveCount(2)
      await expect(harness.locator('.preview-line.excluded').last()).toHaveText('Settings: Excluded')

      const { data } = await captureExport(harness)
      expect(data.decks).toHaveLength(2)
      expect(data.masteryData).toHaveLength(2)
      expect(data.quizHistory).toEqual([])
      expect(data.questionAnswers).toEqual([])
      expect(data.settings).toEqual({})
   })

   test('export button is disabled when nothing is selected', async ({ harness }) => {
      await seedAndOpenPage(harness)
      for (const id of ['export-decks', 'export-quiz-history', 'export-mastery-data', 'export-settings']) {
         await harness.uncheck(`#${id}`)
      }
      await expect(harness.locator('#export-data')).toBeDisabled()
      await harness.check('#export-decks')
      await expect(harness.locator('#export-data')).toBeEnabled()
   })

   test('preview counts reflect the seeded data', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const lines = await harness.locator('.preview-line').allInnerTexts()
      expect(lines).toEqual([
         'Decks: 2, Cards: 3',
         'Quizzes: 1, Answers: 2',
         'Mastered Cards: 1',
         'Settings: Included'
      ])
   })
})

test.describe('import', () => {
   test('rejects a file that is not JSON', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, 'not json at all')
      expect(fb).toEqual({ text: 'Error: Invalid JSON file.', cls: 'import-feedback error', confirmAsked: false })
   })

   test('rejects JSON with no recognizable sections', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, JSON.stringify({ foo: 1, decks: 'nope' }))
      expect(fb.text).toBe('Error: File does not contain recognizable flashcard data.')
      expect(fb.cls).toBe('import-feedback error')
      expect(fb.confirmAsked).toBe(false)
   })

   test('merge (Cancel on the prompt) appends decks and shallow-merges settings', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const payload = JSON.stringify({
         decks: [{ deckId: 'new1', title: 'Gamma', cards: [] }],
         settings: { masteryStreakCount: 5 }
      })
      const fb = await importJson(harness, payload, { confirmResult: false })
      expect(fb).toEqual({ text: 'Import successful!', cls: 'import-feedback success', confirmAsked: true })

      const state = await harness.evaluate(() => ({
         titles: stateMgr.decks.map(d => d.title),
         masteryStreakCount: stateMgr.account.settings.masteryStreakCount,
         reviewCycleDays: stateMgr.account.settings.reviewCycleDays
      }))
      expect(state.titles).toEqual(['Alpha', 'Beta', 'Gamma'])
      expect(state.masteryStreakCount).toBe(5)
      expect(state.reviewCycleDays).toBe(14)
   })

   test('overwrite (OK on the prompt) replaces decks and settings', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const payload = JSON.stringify({
         decks: [{ deckId: 'only', title: 'Only', cards: [] }],
         settings: { masteryStreakCount: 9 }
      })
      const fb = await importJson(harness, payload, { confirmResult: true })
      expect(fb.text).toBe('Import successful!')

      const state = await harness.evaluate(() => ({
         titles: stateMgr.decks.map(d => d.title),
         settings: stateMgr.account.settings
      }))
      expect(state.titles).toEqual(['Only'])
      expect(state.settings).toEqual({ masteryStreakCount: 9 })
   })

   test('accepts a legacy "quizzes" key as quiz history', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, JSON.stringify({ quizzes: [{ id: 'q1' }] }), { confirmResult: true })
      expect(fb.text).toBe('Import successful!')
      const history = await harness.evaluate(() => stateMgr.quizHistory)
      expect(history).toEqual([{ id: 'q1' }])
   })

   test('an export can be re-imported without error', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const { data } = await captureExport(harness)
      const fb = await importJson(harness, JSON.stringify(data), { confirmResult: true })
      expect(fb.text).toBe('Import successful!')
   })
})

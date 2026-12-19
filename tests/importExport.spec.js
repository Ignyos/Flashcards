// @ts-check
// Integration tests for the Import / Export page. The export tests lock down the
// two file kinds (full-backup and decks); the import tests cover the current
// in-memory behavior and will be replaced when import persistence lands.
const { test, expect } = require('./fixtures')

/**
 * Seeds two students. "Exporter" (selected) has two decks, cards, a completed quiz
 * with answers, and a mastered card. "Other" has one deck with one card and should
 * never appear in a decks-only export. Boots the app on the Import / Export page.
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
      // Soft-deleted card: excluded from previews and from decks-only exports.
      await dbCtx.card.add(new Card({ id: 'b2', deckId: deckB.id, shortPhrase: 'B2', phrase: '<p>gone</p>', answer: '<p>gone</p>', deletedDate: new Date().toISOString() }))

      const quiz = new Quiz({ accountId: acct.id, allDeckIds: [deckA.id], allCardIds: ['a1', 'a2'], answeredCardIds: ['a1', 'a2'], completeDate: new Date().toISOString() })
      await dbCtx.quiz.add(quiz)
      await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: quiz.id, cardId: 'a1', answeredCorrectly: true }))
      await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: quiz.id, cardId: 'a2', answeredCorrectly: false }))

      const other = new Account({ name: 'Other' })
      await dbCtx.account.add(other)
      const deckC = new Deck({ title: 'Gamma' })
      await dbCtx.deck.add(deckC)
      await dbCtx.accountDeck.add(new AccountDeck({ accountId: other.id, deckId: deckC.id }))
      await dbCtx.card.add(new Card({ id: 'c1', deckId: deckC.id, shortPhrase: 'C1', phrase: '<p>C1?</p>', answer: '<p>c1</p>' }))

      return { accountId: acct.id, otherId: other.id, deckA: deckA.id, deckB: deckB.id, deckC: deckC.id, quizId: quiz.id }
   })

   await harness.goto('/')
   await expect(harness.locator('#page h1')).toHaveText('Import / Export')
   await expect(harness.locator('#export-preview')).toContainText('Students: 2')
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

test.describe('export: full backup', () => {
   test('is the default mode and dumps every store for every student', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      await expect(harness.locator('#export-mode-full')).toBeChecked()
      await expect(harness.locator('#deck-picker')).toBeHidden()

      const { filename, data } = await captureExport(harness)
      expect(filename).toMatch(/^flashcards-backup-\d{4}-\d{2}-\d{2}\.json$/)
      expect(Object.keys(data)).toEqual(
         ['kind', 'schemaVersion', 'exportDate', 'accounts', 'accountDecks', 'decks', 'cards', 'quizzes', 'questionAnswers', 'metadata'])
      expect(data.kind).toBe('full-backup')
      expect(data.schemaVersion).toBe(4)
      expect(new Date(data.exportDate).toString()).not.toBe('Invalid Date')

      expect(data.accounts.map(a => a.name).sort()).toEqual(['Exporter', 'Other'])
      expect(data.accounts.find(a => a.id === ids.accountId).settings.reviewCycleDays).toBe(14)
      expect(data.accountDecks).toHaveLength(3)
      expect(data.accountDecks.find(ad => ad.deckId === ids.deckA).masteredCardIds).toEqual(['a1'])
      expect(data.decks.map(d => d.title).sort()).toEqual(['Alpha', 'Beta', 'Gamma'])
      // Raw dump: the soft-deleted card is included, with its deletedDate intact.
      expect(data.cards.map(c => c.id).sort()).toEqual(['a1', 'a2', 'b1', 'b2', 'c1'])
      expect(data.cards.find(c => c.id === 'b2').deletedDate).toEqual(expect.any(String))
      expect(data.quizzes.map(q => q.id)).toEqual([ids.quizId])
      expect(data.questionAnswers).toHaveLength(2)
      expect(data.questionAnswers.every(a => typeof a.answeredAt === 'string')).toBe(true)
      expect(data.metadata).toEqual({ selectedAccountId: ids.accountId })
   })

   test('preview shows store-wide counts with live cards only', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const lines = await harness.locator('.preview-line').allInnerTexts()
      expect(lines).toEqual(['Students: 2', 'Decks: 3, Cards: 4', 'Quizzes: 1, Answers: 2'])
   })
})

test.describe('export: decks only', () => {
   test('lists only the current student\'s decks with live card counts, all selected', async ({ harness }) => {
      await seedAndOpenPage(harness)
      await harness.check('#export-mode-decks')
      await expect(harness.locator('#deck-picker')).toBeVisible()
      await expect(harness.locator('#deck-picker-select-all')).toBeChecked()
      const rows = await harness.locator('.deck-picker-row:not(.deck-picker-all)').allInnerTexts()
      expect(rows.map(r => r.replace(/\s+/g, ' ').trim())).toEqual(['Alpha 2 cards', 'Beta 1 card'])
      await expect(harness.locator('.preview-line').first()).toHaveText('Decks: 2, Cards: 3')
   })

   test('writes the chosen decks with live cards and no student data', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      await harness.check('#export-mode-decks')
      await harness.uncheck(`#deck-picker input[data-deck-id="${ids.deckA}"]`)
      await expect(harness.locator('#deck-picker-select-all')).not.toBeChecked()
      await expect(harness.locator('.preview-line').first()).toHaveText('Decks: 1, Cards: 1')

      const { filename, data } = await captureExport(harness)
      expect(filename).toMatch(/^flashcards-decks-\d{4}-\d{2}-\d{2}\.json$/)
      expect(Object.keys(data)).toEqual(['kind', 'schemaVersion', 'exportDate', 'subjects', 'decks'])
      expect(data.kind).toBe('decks')
      expect(data.schemaVersion).toBe(4)
      expect(data.subjects).toEqual([])
      expect(data.decks).toEqual([{
         deckId: ids.deckB,
         title: 'Beta',
         subjectId: null,
         cards: [{ id: 'b1', shortPhrase: 'B1', phrase: '<p>B1?</p>', answer: '<p>b1</p>' }] // b2 is soft-deleted
      }])
      const text = JSON.stringify(data)
      for (const forbidden of ['Exporter', 'Other', 'masteredCardIds', 'answeredCorrectly', 'reviewCycleDays', ids.accountId]) {
         expect(text).not.toContain(forbidden)
      }
   })

   test('select-all toggles every deck and the button disables with none chosen', async ({ harness }) => {
      await seedAndOpenPage(harness)
      await harness.check('#export-mode-decks')
      await harness.uncheck('#deck-picker-select-all')
      expect(await harness.locator('#deck-picker input[data-deck-id]:checked').count()).toBe(0)
      await expect(harness.locator('#export-data')).toBeDisabled()
      await expect(harness.locator('.preview-line').first()).toHaveText('Decks: 0, Cards: 0')

      await harness.check('#deck-picker-select-all')
      expect(await harness.locator('#deck-picker input[data-deck-id]:checked').count()).toBe(2)
      await expect(harness.locator('#export-data')).toBeEnabled()

      // Switching back to full re-enables regardless of the picker.
      await harness.uncheck('#deck-picker-select-all')
      await harness.check('#export-mode-full')
      await expect(harness.locator('#export-data')).toBeEnabled()
      await expect(harness.locator('#deck-picker')).toBeHidden()
   })

   test('shows an empty-state message for a student with no decks', async ({ harness }) => {
      await harness.goto('/tests/harness.html')
      await harness.evaluate(() => window.harnessReady)
      await harness.evaluate(async () => {
         const acct = new Account({ name: 'Empty' })
         acct.state.currentPage = pages.IMPORT_EXPORT
         await dbCtx.account.add(acct)
         await dbCtx.metadata.setSelectedAccountId(acct.id)
      })
      await harness.goto('/')
      await harness.check('#export-mode-decks')
      await expect(harness.locator('.deck-picker-empty')).toHaveText('This student has no decks to export.')
      await expect(harness.locator('#export-data')).toBeDisabled()
   })
})

test.describe('dbCtx.exporter', () => {
   test('decks() skips unknown deck ids', async ({ harness }) => {
      await harness.goto('/tests/harness.html')
      await harness.evaluate(() => window.harnessReady)
      const result = await harness.evaluate(async () => {
         const deck = new Deck({ id: 'real01', title: 'Real' })
         await dbCtx.deck.add(deck)
         await dbCtx.card.add(new Card({ id: 'k1', deckId: 'real01', shortPhrase: 'K' }))
         const file = await dbCtx.exporter.decks(['nope', 'real01'])
         return file.decks.map(d => d.deckId)
      })
      expect(result).toEqual(['real01'])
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

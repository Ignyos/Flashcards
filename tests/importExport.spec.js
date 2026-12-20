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

/**
 * Feeds a JSON string through the page's import pipeline. `answers` is an
 * ordered list of modal button values to click as modals appear (e.g.
 * ['restore'] or ['skip', 'overwrite']). Returns feedback plus the modals seen.
 */
async function importJson(harness, json, answers = []) {
   return harness.evaluate(async ({ json, answers }) => {
      const seen = []
      const queue = [...answers]
      const observer = new MutationObserver(() => {
         const modal = document.querySelector('.modal.choice')
         if (!modal || modal.dataset.answered) return
         modal.dataset.answered = '1'
         seen.push({
            title: modal.querySelector('.title')?.innerText ?? '',
            buttons: [...modal.querySelectorAll('.modal-btn')].map(b => b.dataset.value)
         })
         const value = queue.shift()
         const btn = modal.querySelector(`.modal-btn[data-value="${value}"]`)
         if (btn) setTimeout(() => btn.click(), 0)
      })
      observer.observe(document.body, { childList: true })
      let result
      try {
         result = await page.importFile(new File([json], 'import.json', { type: 'application/json' }))
      } finally {
         observer.disconnect()
      }
      const fb = document.getElementById('import-feedback')
      return { result, text: fb.innerText, cls: fb.className, modals: seen }
   }, { json, answers })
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
      expect(data.schemaVersion).toBe(5)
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
      expect(data.schemaVersion).toBe(5)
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

test.describe('import: validation and detection', () => {
   test('rejects a file that is not JSON', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, 'not json at all')
      expect(fb).toMatchObject({ result: false, text: 'Error: Invalid JSON file.', cls: 'import-feedback error', modals: [] })
   })

   test('rejects JSON with no recognizable kind or shape', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, JSON.stringify({ foo: 1, decks: 'nope' }))
      expect(fb.result).toBe(false)
      expect(fb.text).toBe('Error: File does not contain recognizable flashcard data.')
      expect(fb.modals).toEqual([])
   })

   test('rejects a file from a newer schema version before showing any modal', async ({ harness }) => {
      await seedAndOpenPage(harness)
      const fb = await importJson(harness, JSON.stringify({ kind: 'decks', schemaVersion: 99, decks: [] }))
      expect(fb.result).toBe(false)
      expect(fb.text).toBe('Error: This file was exported from a newer version of the app. Update the app and try again.')
      expect(fb.modals).toEqual([])
   })

   test('rejects the whole file when one card is invalid and writes nothing', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const file = { kind: 'decks', decks: [
         { deckId: 'good', title: 'Good', cards: [{ id: 'g1', shortPhrase: 'G', phrase: 'p', answer: 'a' }] },
         { deckId: 'bad', title: 'Bad', cards: [{ shortPhrase: 'no id', phrase: 'p', answer: 'a' }] }
      ] }
      const fb = await importJson(harness, JSON.stringify(file))
      expect(fb.result).toBe(false)
      expect(fb.text).toBe('Error: decks[1].cards[0].id is missing. Nothing was imported.')
      expect(fb.modals).toEqual([])
      const written = await harness.evaluate(async (accountId) => ({
         good: !!(await dbCtx.deck.get('good')),
         links: (await dbCtx.accountDeck.all(accountId)).length
      }), ids.accountId)
      expect(written).toEqual({ good: false, links: 2 })
   })

   test('detects kind by shape when the kind field is absent', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const minimal = { decks: [{ deckId: 'shape1', title: 'Shape', cards: [{ id: 's1', shortPhrase: 'S', phrase: 'p', answer: 'a' }] }] }
      const fb = await importJson(harness, JSON.stringify(minimal))
      expect(fb.result).toBe(true)
      expect(fb.text).toBe('Imported 1 deck, 1 cards.')
      const linked = await harness.evaluate(async (accountId) => (await dbCtx.accountDeck.list(accountId)).map(d => d.title).sort(), ids.accountId)
      expect(linked).toEqual(['Alpha', 'Beta', 'Shape'])
   })
})

test.describe('import: decks file', () => {
   test('adds new decks to the current student and refreshes the page', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const file = { kind: 'decks', schemaVersion: 4, subjects: [], decks: [
         { deckId: 'new1', title: 'Delta', subjectId: null, cards: [{ id: 'n1', shortPhrase: 'N1', phrase: '<p>q</p>', answer: '<p>a</p>' }, { id: 'n2', shortPhrase: 'N2', phrase: '<p>q</p>', answer: '<p>a</p>' }] }
      ] }
      const fb = await importJson(harness, JSON.stringify(file))
      expect(fb).toMatchObject({ result: true, text: 'Imported 1 deck, 2 cards.', cls: 'import-feedback success', modals: [] })

      // Page refreshed: deck picker and preview include the new deck.
      await harness.check('#export-mode-decks')
      const rows = await harness.locator('.deck-picker-row:not(.deck-picker-all)').allInnerTexts()
      expect(rows.map(r => r.replace(/\s+/g, ' ').trim())).toEqual(['Alpha 2 cards', 'Beta 1 card', 'Delta 2 cards'])
      await expect(harness.locator('.preview-line').first()).toHaveText('Decks: 3, Cards: 5')

      // Persisted: survives reload, and the other student is untouched.
      await harness.reload()
      await expect(harness.locator('#page h1')).toHaveText('Import / Export')
      const after = await harness.evaluate(async ({ accountId, otherId }) => ({
         mine: (await dbCtx.accountDeck.list(accountId)).map(d => d.title).sort(),
         other: (await dbCtx.accountDeck.list(otherId)).map(d => d.title),
         cards: (await dbCtx.card.byDeckId('new1')).map(c => c.shortPhrase)
      }), ids)
      expect(after).toEqual({ mine: ['Alpha', 'Beta', 'Delta'], other: ['Gamma'], cards: ['N1', 'N2'] })
   })

   test('asks per existing deck; Replace swaps title and cards, Skip leaves it alone', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const file = { kind: 'decks', decks: [
         { deckId: ids.deckA, title: 'Alpha v2', cards: [{ id: 'a1', shortPhrase: 'A1 new', phrase: 'p', answer: 'a' }] },
         { deckId: ids.deckB, title: 'Beta v2', cards: [{ id: 'bX', shortPhrase: 'BX', phrase: 'p', answer: 'a' }] }
      ] }
      const fb = await importJson(harness, JSON.stringify(file), ['overwrite', 'skip'])
      expect(fb.modals).toEqual([
         { title: 'Deck already exists', buttons: ['skip', 'overwrite'] },
         { title: 'Deck already exists', buttons: ['skip', 'overwrite'] }
      ])
      expect(fb).toMatchObject({ result: true, text: 'Imported 1 deck (1 replaced, 1 skipped), 1 cards.', cls: 'import-feedback success' })

      const after = await harness.evaluate(async ({ deckA, deckB }) => ({
         aTitle: (await dbCtx.deck.get(deckA)).title,
         aCards: (await dbCtx.card.byDeckId(deckA)).map(c => c.shortPhrase), // a2 removed
         bTitle: (await dbCtx.deck.get(deckB)).title,
         bCards: (await dbCtx.card.byDeckId(deckB)).map(c => c.shortPhrase)
      }), ids)
      expect(after).toEqual({ aTitle: 'Alpha v2', aCards: ['A1 new'], bTitle: 'Beta', bCards: ['B1'] })
   })

   test('dismissing the conflict modal counts as Skip', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const file = { kind: 'decks', decks: [{ deckId: ids.deckA, title: 'Nope', cards: [] }] }
      // No answer queued: the observer records the modal but clicks nothing, so
      // dismiss it via the backdrop after it appears.
      const fb = await harness.evaluate(async (json) => {
         const p = page.importFile(new File([json], 'i.json', { type: 'application/json' }))
         await new Promise(r => setTimeout(r, 200))
         document.getElementById('modal-bg').click()
         const result = await p
         return { result, text: document.getElementById('import-feedback').innerText }
      }, JSON.stringify(file))
      expect(fb).toEqual({ result: false, text: 'Imported 0 decks (1 skipped), 0 cards.' })
      const title = await harness.evaluate((deckA) => dbCtx.deck.get(deckA).then(d => d.title), ids.deckA)
      expect(title).toBe('Alpha')
   })

   test('refuses a decks file when no student is selected', async ({ harness }) => {
      await seedAndOpenPage(harness)
      // Simulate the selection being lost after the page is built.
      const fb = await harness.evaluate(async () => {
         stateMgr.metaData.selectedAccountId = ''
         const result = await page.importFile(new File([JSON.stringify({ kind: 'decks', decks: [{ deckId: 'x', title: 'X', cards: [] }] })], 'i.json', { type: 'application/json' }))
         return { result, text: document.getElementById('import-feedback').innerText, written: !!(await dbCtx.deck.get('x')) }
      })
      expect(fb).toEqual({ result: false, text: 'Error: Select a student before importing decks.', written: false })
   })
})

test.describe('import: full backup', () => {
   test('export → wipe → import round-trips every store and survives reload', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const { data: backup } = await captureExport(harness)

      // Wipe by restoring an empty backup, then confirm the device looks empty.
      const wipe = { kind: 'full-backup', accounts: [], accountDecks: [], decks: [], cards: [], quizzes: [], questionAnswers: [], metadata: {} }
      const wiped = await importJson(harness, JSON.stringify(wipe), ['restore'])
      expect(wiped.result).toBe(true)
      expect(await harness.evaluate(() => dbCtx.account.all().then(a => a.length))).toBe(0)

      // Restore the real backup.
      const fb = await importJson(harness, JSON.stringify(backup), ['restore'])
      expect(fb.modals).toEqual([{ title: 'Restore full backup?', buttons: ['cancel', 'restore'] }])
      expect(fb).toMatchObject({ result: true, text: 'Restored 2 students, 3 decks, 5 cards, 1 quizzes, 2 answers.', cls: 'import-feedback success' })

      await harness.reload()
      await expect(harness.locator('#page h1')).toHaveText('Import / Export')
      await expect(harness.locator('.acct-name')).toHaveText('Exporter')
      const after = await harness.evaluate(async ({ accountId, otherId, deckA, quizId }) => ({
         names: (await dbCtx.account.all()).map(a => a.name).sort(),
         cycle: (await dbCtx.account.byId(accountId)).settings.reviewCycleDays,
         myDecks: (await dbCtx.accountDeck.list(accountId)).map(d => d.title).sort(),
         otherDecks: (await dbCtx.accountDeck.list(otherId)).map(d => d.title),
         mastered: (await dbCtx.accountDeck.all(accountId)).find(l => l.deckId === deckA).masteredCardIds,
         liveCards: (await dbCtx.card.byDeckId(deckA)).map(c => c.id).sort(),
         softDeletedKept: !!(await dbCtx.card.get('b2'))?.deletedDate,
         quiz: (await dbCtx.quiz.allForAccount(accountId)).map(q => q.id),
         answers: (await dbCtx.questionAnswer.allForAccount(accountId)).length,
         selected: (await dbCtx.metadata.get()).selectedAccountId
      }), ids)
      expect(after).toEqual({
         names: ['Exporter', 'Other'], cycle: 14, myDecks: ['Alpha', 'Beta'], otherDecks: ['Gamma'],
         mastered: ['a1'], liveCards: ['a1', 'a2'], softDeletedKept: true,
         quiz: [ids.quizId], answers: 2, selected: ids.accountId
      })
      // And the export preview reflects the restored data without a manual refresh.
      await expect(harness.locator('.preview-line').first()).toHaveText('Students: 2')
   })

   test('Cancel on the restore modal changes nothing', async ({ harness }) => {
      const ids = await seedAndOpenPage(harness)
      const wipe = { kind: 'full-backup', accounts: [], accountDecks: [], decks: [], cards: [], quizzes: [], questionAnswers: [], metadata: {} }
      const fb = await importJson(harness, JSON.stringify(wipe), ['cancel'])
      expect(fb).toMatchObject({ result: false, text: 'Restore cancelled. Nothing was changed.' })
      expect(fb.modals).toHaveLength(1)
      const names = await harness.evaluate(() => dbCtx.account.all().then(a => a.map(x => x.name).sort()))
      expect(names).toEqual(['Exporter', 'Other'])
      await expect(harness.locator('.acct-name')).toHaveText('Exporter')
      expect(ids.accountId).toEqual(expect.any(String))
   })
})

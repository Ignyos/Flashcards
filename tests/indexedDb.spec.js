// @ts-check
// Integration tests for scripts/indexedDb.js against the real IndexedDB in
// Chromium. Each test starts with a fresh database (see fixtures.js).
const { test, expect } = require('./fixtures')

test.beforeEach(async ({ harness }) => {
   await harness.goto('/tests/harness.html')
   await harness.evaluate(() => window.harnessReady)
})

test.describe('schema', () => {
   test('creates every object store and seeds metadata on first open', async ({ harness }) => {
      const result = await harness.evaluate(async () => ({
         stores: [...db.objectStoreNames].sort(),
         version: db.version,
         metadata: await dbCtx.metadata.get()
      }))
      expect(result.stores).toEqual(['account', 'accountDeck', 'card', 'deck', 'metaData', 'questionAnswer', 'quiz'])
      expect(result.version).toBe(3)
      expect(result.metadata).toMatchObject({ id: 1, selectedAccountId: '' })
   })

   test('db is not published before the open request succeeds', async ({ harness }) => {
      // Regression: db used to be assigned inside onupgradeneeded, so on a slow
      // or busy machine ensureDbReady() could resolve mid-upgrade and the first
      // transaction threw "A version change transaction is running". The timing
      // race is hard to force, so observe the cause directly via the harness's
      // open-request trace: on a cold database (which triggers an upgrade), `db`
      // must still be unset at the moment the open request's success handler runs.
      await harness.goto('/tests/blank.html')
      await harness.evaluate(() => new Promise(r => { const q = indexedDB.deleteDatabase('ignyos.flashcards'); q.onsuccess = q.onerror = () => r(undefined) }))
      await harness.goto('/tests/harness.html')
      const result = await harness.evaluate(() => window.harnessReady.then(() => ({
         dbSetBeforeSuccess: window.__dbOpenTrace.dbSetBeforeSuccess,
         dbSetAfter: !!db
      })))
      expect(result).toEqual({ dbSetBeforeSuccess: false, dbSetAfter: true })
   })
})

test.describe('account', () => {
   test('add, exists, byName, all, and update round-trip', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'Alice' })
         await dbCtx.account.add(acct)
         const existsBefore = await dbCtx.account.exists('Alice')
         const missing = await dbCtx.account.exists('Nobody')
         const byName = await dbCtx.account.byName('Alice')

         acct.settings.reviewCycleDays = 7
         await dbCtx.account.update(acct)
         const all = await dbCtx.account.all()
         return {
            existsBefore, missing, byNameId: byName.id,
            count: all.length, isAccountClass: all[0] instanceof Account,
            reviewCycleDays: all[0].settings.reviewCycleDays
         }
      })
      expect(result).toEqual({
         existsBefore: true, missing: false, byNameId: expect.any(String),
         count: 1, isAccountClass: true, reviewCycleDays: 7
      })
   })

   test('enforces unique names', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         await dbCtx.account.add(new Account({ name: 'Dup' }))
         try {
            await dbCtx.account.add(new Account({ name: 'Dup' }))
            return { threw: false, count: (await dbCtx.account.all()).length }
         } catch (e) {
            return { threw: true, count: (await dbCtx.account.all()).length }
         }
      })
      expect(result.threw).toBe(true)
      expect(result.count).toBe(1)
   })

   test('metadata.setSelectedAccountId makes account.current() resolve that account', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const a = new Account({ name: 'A' })
         const b = new Account({ name: 'B' })
         await dbCtx.account.add(a)
         await dbCtx.account.add(b)
         await dbCtx.metadata.setSelectedAccountId(b.id)
         const current = await dbCtx.account.current()
         const meta = await dbCtx.metadata.get()
         return { currentName: current.name, selected: meta.selectedAccountId, bId: b.id }
      })
      expect(result.currentName).toBe('B')
      expect(result.selected).toBe(result.bId)
   })

   test('delete removes the account', async ({ harness }) => {
      const count = await harness.evaluate(async () => {
         const a = new Account({ name: 'Gone' })
         await dbCtx.account.add(a)
         await dbCtx.account.delete(a.id)
         return (await dbCtx.account.all()).length
      })
      expect(count).toBe(0)
   })
})

test.describe('deck and accountDeck', () => {
   test('list() joins AccountDeck with Deck and scopes by account', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const a = new Account({ name: 'A' })
         const b = new Account({ name: 'B' })
         await dbCtx.account.add(a)
         await dbCtx.account.add(b)

         const bio = new Deck({ title: 'Biology' })
         const chem = new Deck({ title: 'Chemistry' })
         await dbCtx.deck.add(bio)
         await dbCtx.deck.add(chem)
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: a.id, deckId: bio.id, isSelected: true }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: a.id, deckId: chem.id }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: b.id, deckId: chem.id }))

         const aList = await dbCtx.accountDeck.list(a.id)
         const bList = await dbCtx.accountDeck.list(b.id)
         return {
            aTitles: aList.map(d => d.title).sort(),
            aSelected: aList.find(d => d.title === 'Biology').isSelected,
            aIsListItem: aList.every(d => d instanceof DeckListItem),
            bTitles: bList.map(d => d.title)
         }
      })
      expect(result).toEqual({
         aTitles: ['Biology', 'Chemistry'], aSelected: true, aIsListItem: true, bTitles: ['Chemistry']
      })
   })

   test('accountDeck.delete removes only that account\'s link; the shared deck survives', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const a = new Account({ name: 'A' })
         const b = new Account({ name: 'B' })
         await dbCtx.account.add(a)
         await dbCtx.account.add(b)
         const deck = new Deck({ title: 'Shared' })
         await dbCtx.deck.add(deck)
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: a.id, deckId: deck.id }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: b.id, deckId: deck.id }))

         await dbCtx.accountDeck.delete(a.id, deck.id)
         return {
            aCount: (await dbCtx.accountDeck.all(a.id)).length,
            bCount: (await dbCtx.accountDeck.all(b.id)).length,
            deckStillExists: !!(await dbCtx.deck.get(deck.id))
         }
      })
      expect(result).toEqual({ aCount: 0, bCount: 1, deckStillExists: true })
   })

   test('accountDeck.update persists selectedCardId and masteredCardIds', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const a = new Account({ name: 'A' })
         await dbCtx.account.add(a)
         const deck = new Deck({ title: 'D' })
         await dbCtx.deck.add(deck)
         const ad = new AccountDeck({ accountId: a.id, deckId: deck.id })
         await dbCtx.accountDeck.add(ad)

         ad.selectedCardId = 'card9'
         ad.masteredCardIds = ['card1', 'card2']
         await dbCtx.accountDeck.update(ad)
         const [stored] = await dbCtx.accountDeck.all(a.id)
         return { selectedCardId: stored.selectedCardId, mastered: stored.masteredCardIds }
      })
      expect(result).toEqual({ selectedCardId: 'card9', mastered: ['card1', 'card2'] })
   })
})

test.describe('card', () => {
   test('byDeckId returns only live cards for that deck, sorted by shortPhrase', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         await dbCtx.card.add(new Card({ id: 'c1', deckId: 'd1', shortPhrase: 'Zebra' }))
         await dbCtx.card.add(new Card({ id: 'c2', deckId: 'd1', shortPhrase: 'Apple' }))
         await dbCtx.card.add(new Card({ id: 'c3', deckId: 'd1', shortPhrase: 'Mango', deletedDate: new Date().toISOString() }))
         await dbCtx.card.add(new Card({ id: 'c4', deckId: 'd2', shortPhrase: 'Other' }))
         const cards = await dbCtx.card.byDeckId('d1')
         return { phrases: cards.map(c => c.shortPhrase), empty: await dbCtx.card.byDeckId('') }
      })
      expect(result.phrases).toEqual(['Apple', 'Zebra'])
      expect(result.empty).toEqual([])
   })

   test('exists, get, update, and delete round-trip', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const card = new Card({ id: 'c1', deckId: 'd1', shortPhrase: 'Q', phrase: '<p>Q?</p>', answer: '<p>A</p>' })
         await dbCtx.card.add(card)
         const existsBefore = await dbCtx.card.exists('c1')
         card.answer = '<p>B</p>'
         await dbCtx.card.update(card)
         const updated = await dbCtx.card.get('c1')
         await dbCtx.card.delete('c1')
         return { existsBefore, updatedAnswer: updated.answer, existsAfter: await dbCtx.card.exists('c1') }
      })
      expect(result).toEqual({ existsBefore: true, updatedAnswer: '<p>B</p>', existsAfter: false })
   })

   test('newCardId never returns an id that already exists', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const existing = await newCardId()
         await dbCtx.card.add(new Card({ id: existing, deckId: 'd1', shortPhrase: 'x' }))
         const next = await newCardId()
         return { existing, next, nextExists: await dbCtx.card.exists(next) }
      })
      expect(result.next).toMatch(/^[A-Za-z0-9]{6}$/)
      expect(result.next).not.toBe(result.existing)
      expect(result.nextExists).toBe(false)
   })
})

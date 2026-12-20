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
      expect(result.stores).toEqual(['account', 'accountDeck', 'card', 'deck', 'metaData', 'questionAnswer', 'quiz', 'subject'])
      expect(result.version).toBe(5)
      expect(result.metadata).toMatchObject({ id: 1, selectedAccountId: '' })
   })

   test('upgrading from v3 drops questionAnswer rows that used timestamp ids', async ({ harness }) => {
      // Simulate a pre-v4 database: open at version 3 with the old store shape
      // and a legacy row, close it, then load the harness (which opens at v4).
      await harness.goto('/tests/blank.html')
      await harness.evaluate(() => new Promise(r => { const q = indexedDB.deleteDatabase('ignyos.flashcards'); q.onsuccess = q.onerror = () => r(undefined) }))
      await harness.evaluate(() => new Promise((resolve, reject) => {
         const req = indexedDB.open('ignyos.flashcards', 3)
         req.onupgradeneeded = (e) => {
            const d = e.target.result
            d.createObjectStore('account', { keyPath: 'id' }).createIndex('name', 'name', { unique: true })
            d.createObjectStore('metaData', { keyPath: 'id' }).add({ id: 1, selectedAccountId: '' })
            d.createObjectStore('questionAnswer', { keyPath: 'id' }).createIndex('compsiteIndex', ['accountId', 'quizId'])
         }
         req.onsuccess = (e) => {
            const d = e.target.result
            const tx = d.transaction(['account', 'questionAnswer'], 'readwrite')
            tx.objectStore('account').add({ id: 'keep', name: 'Kept' })
            tx.objectStore('questionAnswer').add({ id: '2025-01-01T00:00:00.000Z', accountId: 'keep', quizId: 'q', cardId: 'c' })
            tx.oncomplete = () => { d.close(); resolve(undefined) }
            tx.onerror = () => reject(tx.error)
         }
         req.onerror = () => reject(req.error)
      }))
      await harness.goto('/tests/harness.html')
      const result = await harness.evaluate(async () => {
         await window.harnessReady
         const accounts = await dbCtx.account.all()
         const answers = await dbCtx.questionAnswer.allForAccount('keep')
         return { version: db.version, accountNames: accounts.map(a => a.name), answerCount: answers.length, hasStore: db.objectStoreNames.contains('questionAnswer') }
      })
      expect(result).toEqual({ version: 5, accountNames: ['Kept'], answerCount: 0, hasStore: true })
   })

   test('upgrading from v4 creates subject store without rewriting existing decks', async ({ harness }) => {
      await harness.goto('/tests/blank.html')
      await harness.evaluate(() => new Promise((resolve, reject) => {
         const deleteRequest = indexedDB.deleteDatabase('ignyos.flashcards')
         deleteRequest.onsuccess = () => resolve(undefined)
         deleteRequest.onerror = () => reject(deleteRequest.error)
      }))
      await harness.evaluate(() => new Promise((resolve, reject) => {
         const request = indexedDB.open('ignyos.flashcards', 4)
         request.onupgradeneeded = (event) => {
            event.target.result.createObjectStore('deck', { keyPath: 'id' })
         }
         request.onsuccess = (event) => {
            const database = event.target.result
            const transaction = database.transaction('deck', 'readwrite')
            transaction.objectStore('deck').add({ id: 'legacy', title: 'Legacy', deletedDate: null })
            transaction.oncomplete = () => { database.close(); resolve(undefined) }
            transaction.onerror = () => reject(transaction.error)
         }
         request.onerror = () => reject(request.error)
      }))

      await harness.goto('/tests/harness.html')
      const result = await harness.evaluate(async () => {
         await window.harnessReady
         const stored = await dbCtx.deck.get('legacy')
         const subjectIndex = db.transaction('subject').objectStore('subject').index('nameKey')
         return {
            version: db.version,
            hasSubjectStore: db.objectStoreNames.contains('subject'),
            uniqueNameIndex: subjectIndex.unique,
            stored,
            modelSubjectId: new Deck(stored).subjectId
         }
      })
      expect(result).toEqual({
         version: 5,
         hasSubjectStore: true,
         uniqueNameIndex: true,
         stored: { id: 'legacy', title: 'Legacy', deletedDate: null },
         modelSubjectId: null
      })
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

   test('deck.update persists subjectId', async ({ harness }) => {
      const subject = await harness.evaluate(async () => {
         const deck = new Deck({ id: 'grouped', title: 'Grouped', subjectId: 'subject1' })
         await dbCtx.deck.add(deck)
         deck.subjectId = 'subject2'
         await dbCtx.deck.update(deck)
         return (await dbCtx.deck.get(deck.id)).subjectId
      })
      expect(subject).toBe('subject2')
   })
})

test.describe('subject', () => {
   test('add, get, byName, all, and rename round-trip', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const added = await dbCtx.subject.add(new Subject({ name: '  Biology  ' }))
         const byName = await dbCtx.subject.byName('bIoLoGy')
         const byId = await dbCtx.subject.get(added.id)
         const renamed = await dbCtx.subject.rename(added.id, 'Science')
         const all = await dbCtx.subject.all()
         return {
            addedName: added.name,
            byNameId: byName.id,
            byIdName: byId.name,
            renamedName: renamed.name,
            allNames: all.map(subject => subject.name)
         }
      })
      expect(result).toEqual({
         addedName: 'Biology',
         byNameId: expect.any(String),
         byIdName: 'Biology',
         renamedName: 'Science',
         allNames: ['Science']
      })
   })

   test('enforces case-insensitive uniqueness when adding and renaming', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const first = await dbCtx.subject.add(new Subject({ name: 'Biology' }))
         let duplicateAdd = false
         let duplicateRename = false
         try {
            await dbCtx.subject.add(new Subject({ name: 'BIOLOGY' }))
         } catch {
            duplicateAdd = true
         }
         const second = await dbCtx.subject.add(new Subject({ name: 'Chemistry' }))
         try {
            await dbCtx.subject.rename(second.id, 'bIoLoGy')
         } catch {
            duplicateRename = true
         }
         return {
            duplicateAdd,
            duplicateRename,
            names: (await dbCtx.subject.all()).map(subject => subject.name).sort()
         }
      })
      expect(result).toEqual({
         duplicateAdd: true,
         duplicateRename: true,
         names: ['Biology', 'Chemistry']
      })
   })

   test('delete removes a subject and ungroups its decks for every student', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const first = new Account({ name: 'First' })
         const second = new Account({ name: 'Second' })
         await dbCtx.account.add(first)
         await dbCtx.account.add(second)
         const subject = await dbCtx.subject.add(new Subject({ name: 'Biology' }))
         const firstDeck = new Deck({ id: 'first1', title: 'Cells', subjectId: subject.id })
         const secondDeck = new Deck({ id: 'second', title: 'Genetics', subjectId: subject.id })
         await dbCtx.deck.add(firstDeck)
         await dbCtx.deck.add(secondDeck)
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: first.id, deckId: firstDeck.id }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: second.id, deckId: secondDeck.id }))

         await dbCtx.subject.delete(subject.id)
         return {
            subject: await dbCtx.subject.get(subject.id),
            firstSubjectId: (await dbCtx.deck.get(firstDeck.id)).subjectId,
            secondSubjectId: (await dbCtx.deck.get(secondDeck.id)).subjectId
         }
      })
      expect(result).toEqual({ subject: undefined, firstSubjectId: null, secondSubjectId: null })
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

test.describe('quiz and questionAnswer add', () => {
   // These methods prune history after the write. They used to read settings from
   // the stateMgr global inside an async onsuccess handler with no error path, so
   // any failure left the caller's promise pending forever. None of these tests
   // boot stateMgr; every call must settle well inside the test timeout.

   test('questionAnswer.add works without stateMgr and prunes beyond the streak threshold', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A', settings: { masteryStreakCount: 2, reviewCycleDays: 30, masteryWindowDays: 30 } })
         await dbCtx.account.add(acct)
         const base = Date.now()
         for (let i = 0; i < 4; i++) {
            await dbCtx.questionAnswer.add(new QuestionAnswer({
               answeredAt: new Date(base + i * 1000).toISOString(), accountId: acct.id, quizId: 'q', cardId: 'c1', answeredCorrectly: true
            }))
         }
         const remaining = await dbCtx.questionAnswer.allForAccount(acct.id)
         return { count: remaining.length, times: remaining.map(a => a.answeredAt).sort(), newest: new Date(base + 3000).toISOString() }
      })
      expect(result.count).toBe(2)
      expect(result.times[1]).toBe(result.newest)
   })

   test('questionAnswer.add prunes answers older than the mastery window', async ({ harness }) => {
      const count = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A', settings: { masteryStreakCount: 10, reviewCycleDays: 30, masteryWindowDays: 7 } })
         await dbCtx.account.add(acct)
         const old = new Date(); old.setDate(old.getDate() - 10)
         await dbCtx.questionAnswer.add(new QuestionAnswer({ answeredAt: old.toISOString(), accountId: acct.id, quizId: 'q', cardId: 'c1', answeredCorrectly: true }))
         await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: 'q', cardId: 'c1', answeredCorrectly: true }))
         return (await dbCtx.questionAnswer.allForAccount(acct.id)).length
      })
      expect(count).toBe(1)
   })

   test('questionAnswer.add accepts explicit settings instead of loading the account', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A', settings: { masteryStreakCount: 10 } })
         await dbCtx.account.add(acct)
         const base = Date.now()
         for (let i = 0; i < 3; i++) {
            await dbCtx.questionAnswer.add(
               new QuestionAnswer({ answeredAt: new Date(base + i * 1000).toISOString(), accountId: acct.id, quizId: 'q', cardId: 'c1', answeredCorrectly: true }),
               { masteryStreakCount: 1, masteryWindowDays: 30 })
         }
         return (await dbCtx.questionAnswer.allForAccount(acct.id)).length
      })
      expect(result).toBe(1)
   })

   test('answers recorded back-to-back in the same millisecond all persist', async ({ harness }) => {
      // Regression: id used to be new Date().toISOString(), so two answers in
      // the same millisecond collided on the primary key.
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A', settings: { masteryStreakCount: 50 } })
         await dbCtx.account.add(acct)
         const answers = Array.from({ length: 25 }, (_, i) => new QuestionAnswer({ accountId: acct.id, quizId: 'q', cardId: `c${i}`, answeredCorrectly: true }))
         const sameMs = new Set(answers.map(a => a.answeredAt)).size < answers.length
         for (const a of answers) await dbCtx.questionAnswer.add(a)
         const stored = await dbCtx.questionAnswer.allForAccount(acct.id)
         return { constructedInSameMs: sameMs, stored: stored.length, uniqueIds: new Set(stored.map(a => a.id)).size, idShape: stored.every(a => /^[A-Za-z0-9]{8}$/.test(a.id)) }
      })
      // Constructing 25 objects synchronously guarantees shared millisecond timestamps.
      expect(result.constructedInSameMs).toBe(true)
      expect(result.stored).toBe(25)
      expect(result.uniqueIds).toBe(25)
      expect(result.idShape).toBe(true)
   })

   test('questionAnswer.add rejects on a duplicate key instead of hanging', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A' })
         await dbCtx.account.add(acct)
         const id = 'dupKey01'
         await dbCtx.questionAnswer.add(new QuestionAnswer({ id, accountId: acct.id, quizId: 'q', cardId: 'c1' }))
         const started = performance.now()
         try {
            await dbCtx.questionAnswer.add(new QuestionAnswer({ id, accountId: acct.id, quizId: 'q', cardId: 'c2' }))
            return { rejected: false }
         } catch (e) {
            return { rejected: true, name: e?.name, ms: performance.now() - started }
         }
      })
      expect(result.rejected).toBe(true)
      expect(result.name).toBe('ConstraintError')
      expect(result.ms).toBeLessThan(2000)
   })

   test('questionAnswer.add rejects when the account cannot be loaded for pruning', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const started = performance.now()
         try {
            await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: 'missing', quizId: 'q', cardId: 'c1' }))
            return { rejected: false }
         } catch (e) {
            return { rejected: true, ms: performance.now() - started }
         }
      })
      expect(result.rejected).toBe(true)
      expect(result.ms).toBeLessThan(2000)
   })

   test('quiz.add works without stateMgr and prunes completed quizzes past the stats window', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A', settings: { statsHistoryAgeInDays: 30 } })
         await dbCtx.account.add(acct)
         const old = new Date(); old.setDate(old.getDate() - 60)
         const recent = new Date(); recent.setDate(recent.getDate() - 5)
         await dbCtx.quiz.add(new Quiz({ id: 'old', accountId: acct.id, completeDate: old.toISOString() }))
         await dbCtx.quiz.add(new Quiz({ id: 'recent', accountId: acct.id, completeDate: recent.toISOString() }))
         await dbCtx.quiz.add(new Quiz({ id: 'open', accountId: acct.id }))
         const ids = (await dbCtx.quiz.allForAccount(acct.id)).map(q => q.id).sort()
         return ids
      })
      expect(result).toEqual(['open', 'recent'])
   })

   test('quiz.add rejects on a duplicate key instead of hanging', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A' })
         await dbCtx.account.add(acct)
         await dbCtx.quiz.add(new Quiz({ id: 'dup', accountId: acct.id }))
         const started = performance.now()
         try {
            await dbCtx.quiz.add(new Quiz({ id: 'dup', accountId: acct.id }))
            return { rejected: false }
         } catch (e) {
            return { rejected: true, name: e?.name, ms: performance.now() - started }
         }
      })
      expect(result).toMatchObject({ rejected: true, name: 'ConstraintError' })
      expect(result.ms).toBeLessThan(2000)
   })

   test('quiz.results builds CardListItems and settles even with no answers', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const acct = new Account({ name: 'A' })
         await dbCtx.account.add(acct)
         await dbCtx.card.add(new Card({ id: 'c1', deckId: 'd', shortPhrase: 'One' }))
         await dbCtx.questionAnswer.add(new QuestionAnswer({ accountId: acct.id, quizId: 'q1', cardId: 'c1', answeredCorrectly: true }))
         const withAnswers = await dbCtx.quiz.results(acct.id, 'q1')
         const empty = await dbCtx.quiz.results(acct.id, 'nope')
         return { count: withAnswers.length, isItem: withAnswers[0] instanceof CardListItem, correct: withAnswers[0].correct, empty }
      })
      expect(result).toEqual({ count: 1, isItem: true, correct: true, empty: [] })
   })
})

test.describe('answeredAt is the time axis', () => {
   // The readers below used to parse `id` as a date. With random ids that would
   // yield NaN and silently break ordering, so each is pinned to answeredAt.

   const day = 24 * 60 * 60 * 1000
   const at = (daysAgo) => new Date(Date.now() - daysAgo * day).toISOString()

   test('byAccountId filters on answeredAt, not id', async ({ harness }) => {
      const cardIds = await harness.evaluate(async ({ old, recent, cutoff }) => {
         const acct = new Account({ name: 'A', settings: { masteryStreakCount: 50, masteryWindowDays: 60, reviewCycleDays: 60 } })
         await dbCtx.account.add(acct)
         // Ids sort opposite to time to prove the filter is not using id.
         await dbCtx.questionAnswer.add(new QuestionAnswer({ id: 'zzzzzzzz', answeredAt: old, accountId: acct.id, quizId: 'q', cardId: 'old' }))
         await dbCtx.questionAnswer.add(new QuestionAnswer({ id: 'aaaaaaaa', answeredAt: recent, accountId: acct.id, quizId: 'q', cardId: 'recent' }))
         return (await dbCtx.questionAnswer.byAccountId(acct.id, cutoff)).map(a => a.cardId)
      }, { old: at(30), recent: at(1), cutoff: at(7) })
      expect(cardIds).toEqual(['recent'])
   })

   test('_detectNewlyMasteredCards orders the streak by answeredAt and applies the window', async ({ harness }) => {
      const result = await harness.evaluate(({ at }) => {
         const mk = (cardId, answeredAt, correct, id) => new QuestionAnswer({ id, cardId, answeredAt, answeredCorrectly: correct, accountId: 'a', quizId: 'q' })
         // "streak": 3 most recent are correct, an older wrong answer must be ignored.
         // Ids are deliberately out of time order.
         const streak = [
            mk('streak', at[3], false, 'id9'),
            mk('streak', at[2], true, 'id1'),
            mk('streak', at[1], true, 'id5'),
            mk('streak', at[0], true, 'id3')
         ]
         // "broken": most recent answer is wrong, so no mastery even with 3 corrects before it.
         const broken = [
            mk('broken', at[3], true, 'id2'),
            mk('broken', at[2], true, 'id4'),
            mk('broken', at[1], true, 'id6'),
            mk('broken', at[0], false, 'id8')
         ]
         // "stale": three corrects but spread wider than the 7-day window.
         const stale = [
            mk('stale', at[4], true, 'idA'),
            mk('stale', at[2], true, 'idB'),
            mk('stale', at[0], true, 'idC')
         ]
         return dbCtx.quiz._detectNewlyMasteredCards([...streak, ...broken, ...stale], 3, 7)
      }, { at: [at(0), at(1), at(2), at(3), at(20)] })
      expect(result).toEqual(['streak'])
   })

   test('_calculateCardPerformance takes oldestAnswerDate from answeredAt', async ({ harness }) => {
      const at5 = at(5)
      const result = await harness.evaluate(({ older, newer }) => {
         const card = new Card({ id: 'c1', deckId: 'd' })
         const answers = [
            new QuestionAnswer({ id: 'aaa', answeredAt: newer, cardId: 'c1', answeredCorrectly: true }),
            new QuestionAnswer({ id: 'zzz', answeredAt: older, cardId: 'c1', answeredCorrectly: false })
         ]
         const [perf] = dbCtx.quiz._calculateCardPerformance([card], answers, 30)
         return { oldest: perf.oldestAnswerDate.toISOString(), successRate: perf.successRate }
      }, { older: at5, newer: at(1) })
      expect(result.oldest).toBe(at5)
      expect(result.successRate).toBe(0.5)
   })
})

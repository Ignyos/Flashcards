// @ts-check
// Tests for dbCtx.importer: detection, version rules, validation, full-backup
// restore, and decks import. No UI; confirmations are supplied as callbacks.
const { test, expect } = require('./fixtures')

test.beforeEach(async ({ harness }) => {
   await harness.goto('/tests/harness.html')
   await harness.evaluate(() => window.harnessReady)
})

/** Builds a valid decks file in the browser context. */
const decksFile = (overrides = {}) => ({
   kind: 'decks', schemaVersion: 4, exportDate: '2026-01-01T00:00:00.000Z', subjects: [],
   decks: [
      { deckId: 'd1', title: 'One', subjectId: null, cards: [
         { id: 'c1', shortPhrase: 'C1', phrase: '<p>q1</p>', answer: '<p>a1</p>' },
         { id: 'c2', shortPhrase: 'C2', phrase: '<p>q2</p>', answer: '<p>a2</p>' }
      ] },
      { deckId: 'd2', title: 'Two', subjectId: null, cards: [
         { id: 'c3', shortPhrase: 'C3', phrase: '<p>q3</p>', answer: '<p>a3</p>' }
      ] }
   ],
   ...overrides
})

test.describe('detectKind', () => {
   test('uses an explicit kind and falls back to shape', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const i = dbCtx.importer
         return {
            explicitFull: i.detectKind({ kind: 'full-backup' }),
            explicitDecks: i.detectKind({ kind: 'decks' }),
            unknownKind: i.detectKind({ kind: 'mystery', decks: [] }),
            shapeFull: i.detectKind({ accounts: [] }),
            shapeDecks: i.detectKind({ decks: [{ cards: [] }] }),
            decksWithoutCards: i.detectKind({ decks: [{ title: 'x' }] }),
            legacy: i.detectKind({ decks: [], quizHistory: [], settings: {} }),
            notObject: i.detectKind('nope'),
            array: i.detectKind([]),
            nul: i.detectKind(null)
         }
      })
      expect(result).toEqual({
         explicitFull: 'full-backup', explicitDecks: 'decks', unknownKind: null,
         shapeFull: 'full-backup', shapeDecks: 'decks', decksWithoutCards: null,
         legacy: null, notObject: null, array: null, nul: null
      })
   })
})

test.describe('checkVersion', () => {
   test('accepts equal and missing, rejects newer, too old, and non-integers', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const i = dbCtx.importer
         return {
            equal: i.checkVersion({ schemaVersion: 5 }),
            missing: i.checkVersion({}),
            newer: i.checkVersion({ schemaVersion: 6 }),
            tooOld: i.checkVersion({ schemaVersion: 3 }),
            notInt: i.checkVersion({ schemaVersion: '5' })
         }
      })
      expect(result.equal).toEqual({ ok: true, version: 5 })
      expect(result.missing).toEqual({ ok: true, version: 4 })
      expect(result.newer.ok).toBe(false)
      expect(result.newer.error).toBe('This file was exported from a newer version of the app. Update the app and try again.')
      expect(result.tooOld.ok).toBe(false)
      expect(result.notInt.ok).toBe(false)
   })

   test('migrate stamps the current version and does not mutate the input', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const input = { kind: 'decks', decks: [] }
         const out = dbCtx.importer.migrate(input, 4)
         return { outVersion: out.schemaVersion, inputUntouched: !('schemaVersion' in input), distinct: out !== input }
      })
      expect(result).toEqual({ outVersion: 5, inputUntouched: true, distinct: true })
   })
})

test.describe('validate', () => {
   test('accepts a well-formed decks file and a minimal hand-made one', async ({ harness }) => {
      const result = await harness.evaluate((file) => ({
         full: dbCtx.importer.validate(file),
         minimal: dbCtx.importer.validate({ kind: 'decks', decks: [{ deckId: 'x', title: 'X', cards: [{ id: 'y', shortPhrase: 's', phrase: 'p', answer: 'a' }] }] })
      }), decksFile())
      expect(result.full).toEqual({ ok: true, kind: 'decks', errors: [] })
      expect(result.minimal).toEqual({ ok: true, kind: 'decks', errors: [] })
   })

   test('reports the first problem with its location and rejects the file', async ({ harness }) => {
      const result = await harness.evaluate((file) => {
         const i = dbCtx.importer
         const missingCardId = structuredClone(file); delete missingCardId.decks[1].cards[0].id
         const missingTitle = structuredClone(file); missingTitle.decks[0].title = ''
         const dupDeck = structuredClone(file); dupDeck.decks[1].deckId = 'd1'
         const dupCard = structuredClone(file); dupCard.decks[1].cards[0].id = 'c1'
         const badField = structuredClone(file); badField.decks[0].cards[0].answer = 42
         return {
            missingCardId: i.validate(missingCardId).errors[0],
            missingTitle: i.validate(missingTitle).errors[0],
            dupDeck: i.validate(dupDeck).errors[0],
            dupCard: i.validate(dupCard).errors[0],
            badField: i.validate(badField).errors[0],
            unrecognized: i.validate({ foo: 1 })
         }
      }, decksFile())
      expect(result.missingCardId).toBe('decks[1].cards[0].id is missing.')
      expect(result.missingTitle).toBe('decks[0].title is missing.')
      expect(result.dupDeck).toBe('decks[1].deckId "d1" is duplicated.')
      expect(result.dupCard).toBe('decks[1].cards[0].id "c1" is duplicated.')
      expect(result.badField).toBe('decks[0].cards[0].answer must be a string.')
      expect(result.unrecognized).toEqual({ ok: false, kind: null, errors: ['File does not contain recognizable flashcard data.'] })
   })

   test('ignores unknown fields such as subjects and subjectId values', async ({ harness }) => {
      const ok = await harness.evaluate((file) => {
         file.subjects = [{ id: 's1', name: 'Science' }]
         file.decks[0].subjectId = 's1'
         file.decks[0].futureField = { anything: true }
         return dbCtx.importer.validate(file).ok
      }, decksFile())
      expect(ok).toBe(true)
   })

   test('validates full-backup rows by required keys', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const i = dbCtx.importer
         const base = { kind: 'full-backup', accounts: [{ id: 'a', name: 'A' }], accountDecks: [], decks: [], cards: [], quizzes: [], questionAnswers: [], metadata: { selectedAccountId: 'a' } }
         const missingStore = structuredClone(base); delete missingStore.cards
         const badRow = structuredClone(base); badRow.questionAnswers = [{ id: 'q', accountId: 'a' }]
         return { ok: i.validate(base), missingStore: i.validate(missingStore).errors[0], badRow: i.validate(badRow).errors[0] }
      })
      expect(result.ok.ok).toBe(true)
      expect(result.missingStore).toBe('"cards" must be an array.')
      expect(result.badRow).toBe('questionAnswers[0].cardId is missing.')
   })
})

test.describe('restoreFullBackup', () => {
   test('replaces every store and restores the selected student', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         // Pre-existing data that must disappear.
         const old = new Account({ name: 'Old' })
         await dbCtx.account.add(old)
         await dbCtx.metadata.setSelectedAccountId(old.id)
         await dbCtx.deck.add(new Deck({ id: 'oldDeck', title: 'Old' }))

         const file = {
            kind: 'full-backup', schemaVersion: 4,
            accounts: [{ id: 'acc1', name: 'Alice', settings: { reviewCycleDays: 9 } }, { id: 'acc2', name: 'Bob' }],
            accountDecks: [{ accountId: 'acc1', deckId: 'dk1', isSelected: true, masteredCardIds: ['cd1'] }],
            decks: [{ id: 'dk1', title: 'Restored' }],
            cards: [{ id: 'cd1', deckId: 'dk1', shortPhrase: 'R' }, { id: 'cd2', deckId: 'dk1', shortPhrase: 'Gone', deletedDate: '2026-01-01T00:00:00.000Z' }],
            quizzes: [{ id: 'qz1', accountId: 'acc1', completeDate: '2026-01-01T00:00:00.000Z', allCardIds: ['cd1'], answeredCardIds: ['cd1'] }],
            questionAnswers: [{ id: 'an1', accountId: 'acc1', quizId: 'qz1', cardId: 'cd1', answeredCorrectly: true, answeredAt: '2026-01-01T00:00:00.000Z' }],
            metadata: { selectedAccountId: 'acc1' }
         }
         const summary = await dbCtx.importer.restoreFullBackup(file)
         const accounts = await dbCtx.account.all()
         const current = await dbCtx.account.current()
         return {
            summary,
            names: accounts.map(a => a.name).sort(),
            aliceCycle: accounts.find(a => a.name === 'Alice').settings.reviewCycleDays,
            aliceWindowClamped: accounts.find(a => a.name === 'Alice').settings.masteryWindowDays,
            currentName: current.name,
            oldDeckGone: !(await dbCtx.deck.get('oldDeck')),
            liveCards: (await dbCtx.card.byDeckId('dk1')).map(c => c.id),
            allCards: (await dbCtx.exporter.dumpStore('card')).length,
            mastered: (await dbCtx.accountDeck.all('acc1'))[0].masteredCardIds,
            quizzes: (await dbCtx.quiz.allForAccount('acc1')).length,
            answers: (await dbCtx.questionAnswer.allForAccount('acc1')).length
         }
      })
      expect(result.summary).toEqual({ accounts: 2, decks: 1, cards: 2, quizzes: 1, questionAnswers: 1, selectedAccountId: 'acc1' })
      expect(result.names).toEqual(['Alice', 'Bob'])
      expect(result.aliceCycle).toBe(9)
      expect(result.aliceWindowClamped).toBe(9)
      expect(result.currentName).toBe('Alice')
      expect(result.oldDeckGone).toBe(true)
      expect(result.liveCards).toEqual(['cd1'])
      expect(result.allCards).toBe(2)
      expect(result.mastered).toEqual(['cd1'])
      expect(result.quizzes).toBe(1)
      expect(result.answers).toBe(1)
   })

   test('clears the selected student when the file does not contain it', async ({ harness }) => {
      const selected = await harness.evaluate(async () => {
         await dbCtx.importer.restoreFullBackup({
            kind: 'full-backup', accounts: [{ id: 'x', name: 'X' }], accountDecks: [], decks: [], cards: [], quizzes: [], questionAnswers: [],
            metadata: { selectedAccountId: 'not-in-file' }
         })
         return (await dbCtx.metadata.get()).selectedAccountId
      })
      expect(selected).toBe('')
   })

   test('is atomic: a failing row leaves the database untouched', async ({ harness }) => {
      const result = await harness.evaluate(async () => {
         const keep = new Account({ name: 'Keep' })
         await dbCtx.account.add(keep)
         // Two accounts with the same name violate the unique "name" index, so the
         // second put fails and the transaction aborts.
         let error = null
         try {
            await dbCtx.importer.restoreFullBackup({
               kind: 'full-backup',
               accounts: [{ id: 'p', name: 'Dup' }, { id: 'q', name: 'Dup' }],
               accountDecks: [], decks: [{ id: 'shouldNotExist', title: 'No' }], cards: [], quizzes: [], questionAnswers: [], metadata: {}
            })
         } catch (e) { error = e?.name ?? String(e) }
         return {
            error,
            names: (await dbCtx.account.all()).map(a => a.name),
            deckWritten: !!(await dbCtx.deck.get('shouldNotExist'))
         }
      })
      expect(result.error).toBe('ConstraintError')
      expect(result.names).toEqual(['Keep'])
      expect(result.deckWritten).toBe(false)
   })
})

test.describe('importDecks', () => {
   /** Seeds a selected student and returns its id. */
   async function seedStudent(harness) {
      return harness.evaluate(async () => {
         const acct = new Account({ name: 'Student' })
         await dbCtx.account.add(acct)
         await dbCtx.metadata.setSelectedAccountId(acct.id)
         return acct.id
      })
   }

   test('adds new decks, cards, and links to the given student only', async ({ harness }) => {
      const accountId = await seedStudent(harness)
      const result = await harness.evaluate(async ({ file, accountId }) => {
         const other = new Account({ name: 'Other' })
         await dbCtx.account.add(other)
         const summary = await dbCtx.importer.importDecks(file, accountId, async () => { throw new Error('should not be asked') })
         const list = await dbCtx.accountDeck.list(accountId)
         return {
            summary,
            titles: list.map(d => d.title).sort(),
            cardsD1: (await dbCtx.card.byDeckId('d1')).map(c => c.shortPhrase),
            otherHas: (await dbCtx.accountDeck.all(other.id)).length,
            quizzes: (await dbCtx.quiz.allForAccount(accountId)).length
         }
      }, { file: decksFile(), accountId })
      expect(result.summary).toEqual({ added: 2, overwritten: 0, skipped: 0, cards: 3 })
      expect(result.titles).toEqual(['One', 'Two'])
      expect(result.cardsD1).toEqual(['C1', 'C2'])
      expect(result.otherHas).toBe(0)
      expect(result.quizzes).toBe(0)
   })

   test('asks per conflicting deck; overwrite replaces title and card set, skip leaves it alone', async ({ harness }) => {
      const accountId = await seedStudent(harness)
      const result = await harness.evaluate(async ({ file, accountId }) => {
         // Both decks already exist for this student with different content.
         await dbCtx.deck.add(new Deck({ id: 'd1', title: 'Old One' }))
         await dbCtx.deck.add(new Deck({ id: 'd2', title: 'Old Two' }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId, deckId: 'd1', masteredCardIds: ['stale'] }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId, deckId: 'd2' }))
         await dbCtx.card.add(new Card({ id: 'c1', deckId: 'd1', shortPhrase: 'OLD C1' }))
         await dbCtx.card.add(new Card({ id: 'stale', deckId: 'd1', shortPhrase: 'Stale' }))
         await dbCtx.card.add(new Card({ id: 'c3', deckId: 'd2', shortPhrase: 'OLD C3' }))

         const asked = []
         const summary = await dbCtx.importer.importDecks(file, accountId, async (conflict) => {
            asked.push(conflict)
            return conflict.deckId === 'd1' ? 'overwrite' : 'skip'
         })
         return {
            summary, asked,
            d1Title: (await dbCtx.deck.get('d1')).title,
            d1Cards: (await dbCtx.card.byDeckId('d1')).map(c => c.shortPhrase).sort(),
            d2Title: (await dbCtx.deck.get('d2')).title,
            d2Cards: (await dbCtx.card.byDeckId('d2')).map(c => c.shortPhrase),
            links: (await dbCtx.accountDeck.all(accountId)).length,
            d1Mastered: (await dbCtx.accountDeck.all(accountId)).find(l => l.deckId === 'd1').masteredCardIds
         }
      }, { file: decksFile(), accountId })
      expect(result.summary).toEqual({ added: 0, overwritten: 1, skipped: 1, cards: 2 })
      expect(result.asked).toEqual([
         { deckId: 'd1', title: 'One', existingTitle: 'Old One' },
         { deckId: 'd2', title: 'Two', existingTitle: 'Old Two' }
      ])
      expect(result.d1Title).toBe('One')
      expect(result.d1Cards).toEqual(['C1', 'C2']) // "Stale" removed, c1 updated
      expect(result.d2Title).toBe('Old Two')
      expect(result.d2Cards).toEqual(['OLD C3'])
      expect(result.links).toBe(2)
      expect(result.d1Mastered).toEqual(['stale']) // link row untouched by overwrite
   })

   test('a deck id that exists for another student but not this one is just linked, not a conflict', async ({ harness }) => {
      const accountId = await seedStudent(harness)
      const result = await harness.evaluate(async ({ file, accountId }) => {
         const other = new Account({ name: 'Other' })
         await dbCtx.account.add(other)
         await dbCtx.deck.add(new Deck({ id: 'd1', title: 'Theirs' }))
         await dbCtx.accountDeck.add(new AccountDeck({ accountId: other.id, deckId: 'd1' }))
         let asked = 0
         const summary = await dbCtx.importer.importDecks({ ...file, decks: [file.decks[0]] }, accountId, async () => { asked++; return 'skip' })
         return { summary, asked, title: (await dbCtx.deck.get('d1')).title, mine: (await dbCtx.accountDeck.all(accountId)).length }
      }, { file: decksFile(), accountId })
      expect(result.asked).toBe(0)
      expect(result.summary).toEqual({ added: 1, overwritten: 0, skipped: 0, cards: 2 })
      expect(result.title).toBe('One') // shared deck row updated to the imported title
      expect(result.mine).toBe(1)
   })

   test('rejects when no student id is given', async ({ harness }) => {
      const message = await harness.evaluate(async (file) => {
         try { await dbCtx.importer.importDecks(file, '', async () => 'skip'); return null }
         catch (e) { return e.message }
      }, decksFile())
      expect(message).toBe('A student must be selected to import decks.')
   })
})

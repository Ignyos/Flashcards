// @ts-check
const { test, expect } = require('./fixtures')

test.beforeEach(async ({ harness }) => {
   await harness.goto('/tests/harness.html')
})

test.describe('AccountSettings', () => {
   test('defaults subjectStates to an object and preserves supplied state', async ({ harness }) => {
      const result = await harness.evaluate(() => ({
         defaults: new AccountSettings().subjectStates,
         supplied: new AccountSettings({ subjectStates: { s1: { expanded: false } } }).subjectStates
      }))
      expect(result).toEqual({ defaults: {}, supplied: { s1: { expanded: false } } })
   })

   test('clamps an explicit masteryWindowDays to reviewCycleDays', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const over = new AccountSettings({ reviewCycleDays: 10, masteryWindowDays: 30 })
         const under = new AccountSettings({ reviewCycleDays: 30, masteryWindowDays: 10 })
         return { over: over.masteryWindowDays, under: under.masteryWindowDays }
      })
      expect(result.over).toBe(10)
      expect(result.under).toBe(10)
   })

   test('clamps the default masteryWindowDays when reviewCycleDays is shorter', async ({ harness }) => {
      const days = await harness.evaluate(() => new AccountSettings({ reviewCycleDays: 7 }).masteryWindowDays)
      expect(days).toBe(7)
   })
})

test.describe('Account', () => {
   test('hydrates nested settings and state into their classes', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const acct = new Account({
            id: 'abc123',
            name: 'Tester',
            settings: { reviewCycleDays: 5 },
            state: { currentPage: 'stats' }
         })
         return {
            id: acct.id,
            settingsIsClass: acct.settings instanceof AccountSettings,
            stateIsClass: acct.state instanceof AccountState,
            reviewCycleDays: acct.settings.reviewCycleDays,
            masteryWindowDays: acct.settings.masteryWindowDays,
            currentPage: acct.state.currentPage,
            defaultQuestionCount: acct.settings.defaultQuestionCount
         }
      })
      expect(result).toEqual({
         id: 'abc123',
         settingsIsClass: true,
         stateIsClass: true,
         reviewCycleDays: 5,
         masteryWindowDays: 5,
         currentPage: 'stats',
         defaultQuestionCount: 10
      })
   })

   test('generates a 6-character id when none is supplied', async ({ harness }) => {
      const ids = await harness.evaluate(() => [new Account().id, new Deck().id, new Quiz().id])
      for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{6}$/)
   })
})

test.describe('Quiz.isComplete', () => {
   test('is true only when every card has been answered', async ({ harness }) => {
      const result = await harness.evaluate(() => ({
         partial: new Quiz({ allCardIds: ['a', 'b', 'c'], answeredCardIds: ['a'] }).isComplete,
         done: new Quiz({ allCardIds: ['a', 'b', 'c'], answeredCardIds: ['a', 'b', 'c'] }).isComplete
      }))
      expect(result.partial).toBe(false)
      expect(result.done).toBe(true)
   })
})

test.describe('DeckListItem', () => {
   test('merges AccountDeck and Deck fields and round-trips via toDeck()', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const acctDeck = new AccountDeck({ accountId: 'acct1', deckId: 'deck1', isSelected: true, masteredCardIds: ['c1'] })
         const deck = new Deck({ id: 'deck1', title: 'Biology', subjectId: 's1' })
         const item = new DeckListItem(acctDeck, deck)
         const back = item.toDeck()
         return {
            deckId: item.deckId, accountId: item.accountId, isSelected: item.isSelected,
            masteredCardIds: item.masteredCardIds, title: item.title, subjectId: item.subjectId,
            backIsDeck: back instanceof Deck, backId: back.id, backTitle: back.title, backSubjectId: back.subjectId
         }
      })
      expect(result).toEqual({
         deckId: 'deck1', accountId: 'acct1', isSelected: true,
         masteredCardIds: ['c1'], title: 'Biology', subjectId: 's1',
         backIsDeck: true, backId: 'deck1', backTitle: 'Biology', backSubjectId: 's1'
      })
   })

   test('fills defaults for legacy AccountDecks missing masteredCardIds and pageStates', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const legacy = { accountId: 'a', deckId: 'd', isSelected: false, selectedCardId: null }
         const item = new DeckListItem(legacy, new Deck({ id: 'd', title: 'T' }))
         return { mastered: item.masteredCardIds, pageStates: item.pageStates, subjectId: item.subjectId, deckSubjectId: item.toDeck().subjectId }
      })
      expect(result.mastered).toEqual([])
      expect(result.pageStates).toEqual({ customQuiz: { expanded: false }, stats: { expanded: false } })
      expect(result.subjectId).toBeNull()
      expect(result.deckSubjectId).toBeNull()
   })
})

test.describe('Subject', () => {
   test('generates id and created defaults and trims the name', async ({ harness }) => {
      const result = await harness.evaluate(() => new Subject({ name: '  Biology  ' }))
      expect(result.id).toMatch(/^[A-Za-z0-9]{6}$/)
      expect(result.created).toEqual(expect.any(String))
      expect(Number.isNaN(Date.parse(result.created))).toBe(false)
      expect(result.name).toBe('Biology')
   })

   test('legacy decks default subjectId to null', async ({ harness }) => {
      const subjectIds = await harness.evaluate(() => [
         new Deck().subjectId,
         new Deck({ id: 'legacy', title: 'Legacy' }).subjectId
      ])
      expect(subjectIds).toEqual([null, null])
   })
})

test.describe('CardListItem', () => {
   test('stays empty when the card and answer do not match', async ({ harness }) => {
      const keys = await harness.evaluate(() => {
         const card = new Card({ id: 'c1', shortPhrase: 'Q' })
         const qa = new QuestionAnswer({ cardId: 'other', answeredCorrectly: true })
         return Object.keys(new CardListItem(card, qa))
      })
      expect(keys).toEqual([])
   })

   test('score is the rounded percentage of correct answers in history', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const card = new Card({ id: 'c1', shortPhrase: 'Q' })
         const qa = new QuestionAnswer({ cardId: 'c1', answeredCorrectly: true })
         const item = new CardListItem(card, qa)
         item.history = [true, true, false]
         const twoThirds = item.score
         item.history = [true, false, false, false, false, false, false]
         const oneSeventh = item.score
         return { correct: item.correct, twoThirds, oneSeventh }
      })
      expect(result.correct).toBe(true)
      expect(result.twoThirds).toBe(67)
      expect(result.oneSeventh).toBe(14)
   })
})

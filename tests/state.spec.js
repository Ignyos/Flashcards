// @ts-check
// Integration tests for scripts/state.js driving the real dbCtx. A StateManager
// is bootstrapped against a seeded account so the flows under test match the app.
const { test, expect } = require('./fixtures')

/**
 * Seeds one account with two decks and some cards, selects the account, and
 * creates a loaded StateManager. Returns ids for use in assertions.
 * @param {import('@playwright/test').Page} harness
 */
async function seed(harness, { cardsInFirstDeck = 3, selectFirstDeck = true } = {}) {
   return harness.evaluate(async ({ cardsInFirstDeck, selectFirstDeck }) => {
      const acct = new Account({ name: 'Tester' })
      await dbCtx.account.add(acct)
      await dbCtx.metadata.setSelectedAccountId(acct.id)

      const deckA = new Deck({ title: 'Alpha' })
      const deckB = new Deck({ title: 'Beta' })
      await dbCtx.deck.add(deckA)
      await dbCtx.deck.add(deckB)
      await dbCtx.accountDeck.add(new AccountDeck({ accountId: acct.id, deckId: deckA.id, isSelected: selectFirstDeck }))
      await dbCtx.accountDeck.add(new AccountDeck({ accountId: acct.id, deckId: deckB.id }))

      const cardIds = []
      for (let i = 0; i < cardsInFirstDeck; i++) {
         const id = `card${i}`
         cardIds.push(id)
         await dbCtx.card.add(new Card({ id, deckId: deckA.id, shortPhrase: `Q${i}`, phrase: `<p>Q${i}</p>`, answer: `<p>A${i}</p>` }))
      }

      // Stub the pieces of App that StateManager calls so no DOM is required.
      // `app` is a top-level `let` in harness.html, so assign the binding, not window.app.
      app = { initSiteHeader: async () => {} }
      messageCenter = { errors: [], addError(m) { this.errors.push(m) }, addInfo() {} }

      stateMgr = new StateManager()
      await stateMgr.loadSite()
      await stateMgr.loadDecks()
      return { accountId: acct.id, deckA: deckA.id, deckB: deckB.id, cardIds }
   }, { cardsInFirstDeck, selectFirstDeck })
}

test.beforeEach(async ({ harness }) => {
   await harness.goto('/tests/harness.html')
   await harness.evaluate(() => window.harnessReady)
})

test.describe('site and account state', () => {
   test('loadSite resolves the selected account and persists page changes', async ({ harness }) => {
      const ids = await seed(harness)
      const result = await harness.evaluate(async () => {
         const before = stateMgr.account.state.currentPage
         await stateMgr.setPage(pages.STATS)
         const stored = await dbCtx.account.byId(stateMgr.account.id)
         return { name: stateMgr.account.name, before, after: stored.state.currentPage }
      })
      expect(result).toEqual({ name: 'Tester', before: 'flashcards', after: 'stats' })
      expect(ids.accountId).toEqual(expect.any(String))
   })

   test('account getter is null when no account is selected', async ({ harness }) => {
      const isNull = await harness.evaluate(async () => {
         stateMgr = new StateManager()
         await stateMgr.loadSite()
         return stateMgr.account === null
      })
      expect(isNull).toBe(true)
   })
})

test.describe('decks', () => {
   test('loadDecks sorts by title and exposes the selected deck via accountDeck', async ({ harness }) => {
      const ids = await seed(harness)
      const result = await harness.evaluate(async (deckB) => {
         await stateMgr.setDeckId(deckB)
         return {
            titles: stateMgr.decks.map(d => d.title),
            deckId: stateMgr.deckId,
            accountDeckTitle: stateMgr.accountDeck?.title
         }
      }, ids.deckB)
      expect(result).toEqual({ titles: ['Alpha', 'Beta'], deckId: ids.deckB, accountDeckTitle: 'Beta' })
   })

   test('deleteAccountDeck removes the deck from state and clears the selection', async ({ harness }) => {
      const ids = await seed(harness)
      const result = await harness.evaluate(async (deckA) => {
         await stateMgr.setDeckId(deckA)
         const target = stateMgr.decks.find(d => d.deckId === deckA)
         await stateMgr.deleteAccountDeck(target)
         const stored = await dbCtx.account.byId(stateMgr.account.id)
         return {
            titles: stateMgr.decks.map(d => d.title),
            selectedInState: stateMgr.deckId,
            selectedInDb: stored.state.selectedDeckId,
            linksInDb: (await dbCtx.accountDeck.all(stateMgr.account.id)).length
         }
      }, ids.deckA)
      expect(result).toEqual({ titles: ['Beta'], selectedInState: '', selectedInDb: '', linksInDb: 1 })
   })

   test('checkSelectedDecksHaveCards reflects whether any selected deck has live cards', async ({ harness }) => {
      await seed(harness, { cardsInFirstDeck: 0 })
      const result = await harness.evaluate(async () => {
         const none = await stateMgr.checkSelectedDecksHaveCards()
         const deckA = stateMgr.decks.find(d => d.title === 'Alpha').deckId
         await dbCtx.card.add(new Card({ id: 'n1', deckId: deckA, shortPhrase: 'New' }))
         const some = await stateMgr.checkSelectedDecksHaveCards()
         return { none, some, flag: stateMgr.selectedDecksHaveCards }
      })
      expect(result).toEqual({ none: false, some: true, flag: true })
   })
})

test.describe('cards', () => {
   test('loadCards, updateCard, and deleteCard keep state and database in sync', async ({ harness }) => {
      const ids = await seed(harness)
      const result = await harness.evaluate(async (deckA) => {
         await stateMgr.setDeckId(deckA)
         await stateMgr.loadCards()
         const loaded = stateMgr.cards.map(c => c.shortPhrase)

         const card = stateMgr.cards[0]
         card.shortPhrase = 'Zzz'
         await stateMgr.updateCard(card)
         const afterUpdate = stateMgr.cards.map(c => c.shortPhrase)
         const storedUpdate = (await dbCtx.card.get(card.id)).shortPhrase

         await stateMgr.deleteCard(card)
         return {
            loaded, afterUpdate, storedUpdate,
            afterDelete: stateMgr.cards.map(c => c.shortPhrase),
            existsAfterDelete: await dbCtx.card.exists(card.id)
         }
      }, ids.deckA)
      expect(result).toEqual({
         loaded: ['Q0', 'Q1', 'Q2'],
         afterUpdate: ['Q1', 'Q2', 'Zzz'],
         storedUpdate: 'Zzz',
         afterDelete: ['Q1', 'Q2'],
         existsAfterDelete: false
      })
   })

   test('setSelectedCard persists on the AccountDeck and getSelectedCard reads it back', async ({ harness }) => {
      const ids = await seed(harness)
      const result = await harness.evaluate(async ({ deckA, cardIds }) => {
         await stateMgr.setSelectedCard(deckA, cardIds[1])
         const stored = (await dbCtx.accountDeck.all(stateMgr.account.id)).find(ad => ad.deckId === deckA)
         return { inState: stateMgr.getSelectedCard(deckA), inDb: stored.selectedCardId }
      }, ids)
      expect(result).toEqual({ inState: ids.cardIds[1], inDb: ids.cardIds[1] })
   })
})

test.describe('quiz', () => {
   test('quiz.create builds a quiz from selected decks only, capped at the question count', async ({ harness }) => {
      const ids = await seed(harness, { cardsInFirstDeck: 5 })
      const result = await harness.evaluate(async ({ accountId, deckA, deckB }) => {
         const quiz = await dbCtx.quiz.create(accountId, 3)
         const latest = await dbCtx.quiz.latest(accountId)
         return {
            isQuiz: quiz instanceof Quiz,
            cardCount: quiz.allCardIds.length,
            deckIds: quiz.allDeckIds,
            complete: quiz.isComplete,
            latestId: latest.id, quizId: quiz.id
         }
      }, ids)
      expect(result.isQuiz).toBe(true)
      expect(result.cardCount).toBe(3)
      expect(result.deckIds).toEqual([ids.deckA])
      expect(result.deckIds).not.toContain(ids.deckB)
      expect(result.complete).toBe(false)
      expect(result.latestId).toBe(result.quizId)
   })

   test('quiz.create returns false when no selected deck has cards', async ({ harness }) => {
      const ids = await seed(harness, { cardsInFirstDeck: 0 })
      const created = await harness.evaluate((accountId) => dbCtx.quiz.create(accountId, 5), ids.accountId)
      expect(created).toBe(false)
   })

   test('loadQuizPage picks an unanswered card, and answering every card completes the quiz', async ({ harness }) => {
      const ids = await seed(harness, { cardsInFirstDeck: 3 })
      const result = await harness.evaluate(async ({ accountId }) => {
         const started = await stateMgr.loadQuizPage()
         const firstCard = stateMgr.card?.id
         const all = [...stateMgr.quiz.allCardIds]

         // QuestionAnswer.id defaults to an ISO timestamp (ms resolution) and is the
         // store's primary key; a tight loop can collide on fast machines, so give
         // each answer a distinct id like real usage (seconds apart) would.
         let tick = Date.now()
         for (const id of all) {
            const answerId = new Date(tick++).toISOString()
            await dbCtx.questionAnswer.add(new QuestionAnswer({ id: answerId, accountId, quizId: stateMgr.quiz.id, cardId: id, answeredCorrectly: true }))
            await stateMgr.updateAnsweredCardIds(id)
         }
         const nextAfterAll = stateMgr.getNextCardId()
         await stateMgr.loadQuizPage()
         const stored = await dbCtx.quiz.latest(accountId)
         const answers = await dbCtx.questionAnswer.allForAccount(accountId)
         return {
            started, firstCardInQuiz: all.includes(firstCard), nextAfterAll,
            completeDateSet: !!stored.completeDate, answerCount: answers.length
         }
      }, ids)
      expect(result).toEqual({
         started: true, firstCardInQuiz: true, nextAfterAll: null, completeDateSet: true, answerCount: 3
      })
   })

   test('createNewQuiz closes an open quiz before creating the next one', async ({ harness }) => {
      const ids = await seed(harness, { cardsInFirstDeck: 4 })
      const result = await harness.evaluate(async ({ accountId }) => {
         const first = await dbCtx.quiz.create(accountId, 2)
         await stateMgr.createNewQuiz()
         const all = await dbCtx.quiz.allForAccount(accountId)
         const firstStored = all.find(q => q.id === first.id)
         const open = all.filter(q => !q.completeDate)
         return { total: all.length, firstClosed: !!firstStored.completeDate, openCount: open.length }
      }, ids)
      expect(result).toEqual({ total: 2, firstClosed: true, openCount: 1 })
   })

   test('loadQuizPage reports an error when no deck is selected', async ({ harness }) => {
      await seed(harness, { selectFirstDeck: false })
      const result = await harness.evaluate(async () => {
         const ok = await stateMgr.loadQuizPage()
         return { ok, errors: messageCenter.errors }
      })
      expect(result.ok).toBe(true)
      expect(result.errors[0]).toMatch(/select at least one deck/i)
   })
})

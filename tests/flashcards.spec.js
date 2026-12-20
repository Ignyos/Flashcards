// @ts-check
const { test, expect } = require('./fixtures')

async function seedFlashcards(harness, setup) {
   await harness.goto('/tests/harness.html')
   await harness.evaluate(() => window.harnessReady)
   await harness.evaluate(async data => {
      for (const account of data.accounts) {
         await dbCtx.account.add(new Account(account))
      }
      for (const subject of data.subjects || []) {
         await dbCtx.subject.add(new Subject(subject))
      }
      for (const deck of data.decks) {
         await dbCtx.deck.add(new Deck(deck))
      }
      for (const link of data.links) {
         await dbCtx.accountDeck.add(new AccountDeck(link))
      }
      await dbCtx.metadata.setSelectedAccountId(data.selectedAccountId)
   }, setup)
   await harness.goto('/')
   await harness.locator('.deck-list').waitFor()
}

test('a student without subjects keeps the flat alphabetical deck list', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [{ id: 'acct1', name: 'Student' }],
      subjects: [],
      decks: [
         { id: 'deck02', title: 'Zebra' },
         { id: 'deck01', title: 'Alpha' }
      ],
      links: [
         { accountId: 'acct1', deckId: 'deck02' },
         { accountId: 'acct1', deckId: 'deck01' }
      ],
      selectedAccountId: 'acct1'
   })

   await expect(harness.locator('.subject-header')).toHaveCount(0)
   await expect(harness.locator('.deck-list > .item')).toHaveCount(2)
   const titles = await harness.locator('.deck-list > .item').evaluateAll(rows =>
      rows.map(row => row.children[1].textContent))
   expect(titles).toEqual(['Alpha', 'Zebra'])
})

test('groups are alphabetical, ungrouped decks come first, and headers are student-visible only', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [
         { id: 'acct1', name: 'First' },
         { id: 'acct2', name: 'Second' }
      ],
      subjects: [
         { id: 'biology', name: 'Biology' },
         { id: 'chemistry', name: 'Chemistry' },
         { id: 'zoology', name: 'Zoology' }
      ],
      decks: [
         { id: 'loose', title: 'Loose' },
         { id: 'zebra', title: 'Zebra', subjectId: 'biology' },
         { id: 'shared', title: 'Shared', subjectId: 'biology' },
         { id: 'chem', title: 'Covalent', subjectId: 'chemistry' },
         { id: 'wildlife', title: 'Wildlife', subjectId: 'zoology' }
      ],
      links: [
         { accountId: 'acct1', deckId: 'loose' },
         { accountId: 'acct1', deckId: 'zebra' },
         { accountId: 'acct1', deckId: 'shared' },
         { accountId: 'acct1', deckId: 'chem' },
         { accountId: 'acct2', deckId: 'shared' },
         { accountId: 'acct2', deckId: 'wildlife' }
      ],
      selectedAccountId: 'acct1'
   })

   const firstStudent = await harness.locator('.deck-list').evaluate(list =>
      Array.from(list.children).map(child => child.classList.contains('subject-group')
         ? `subject:${child.querySelector('.subject-title').textContent}`
         : `deck:${child.children[1].textContent}`))
   expect(firstStudent).toEqual(['deck:Loose', 'subject:Biology', 'subject:Chemistry'])
   const biologyDecks = await harness.locator('[data-subject-id="biology"] .subject-decks > div').evaluateAll(rows =>
      rows.map(row => row.children[1].textContent))
   expect(biologyDecks).toEqual(['Shared', 'Zebra'])

   await harness.evaluate(() => dbCtx.metadata.setSelectedAccountId('acct2'))
   await harness.reload()
   await harness.locator('.deck-list').waitFor()
   const secondStudentSubjects = await harness.locator('.subject-title').allTextContents()
   expect(secondStudentSubjects).toEqual(['Biology', 'Zoology'])
})

test('subject selection checkbox reflects partial state and toggles all group decks', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [{ id: 'acct1', name: 'Student' }],
      subjects: [{ id: 'science', name: 'Science' }],
      decks: [
         { id: 'deck01', title: 'Alpha', subjectId: 'science' },
         { id: 'deck02', title: 'Beta', subjectId: 'science' }
      ],
      links: [
         { accountId: 'acct1', deckId: 'deck01', isSelected: true },
         { accountId: 'acct1', deckId: 'deck02' }
      ],
      selectedAccountId: 'acct1'
   })

   const checkbox = harness.locator('[data-subject-id="science"] [data-subject-select]')
   await expect.poll(() => checkbox.evaluate(input => ({
      checked: input.checked,
      indeterminate: input.indeterminate
   }))).toEqual({ checked: false, indeterminate: true })

   await checkbox.click()
   await expect.poll(() => harness.evaluate(async () =>
      (await dbCtx.accountDeck.all('acct1')).map(deck => deck.isSelected))).toEqual([true, true])
   await expect(checkbox).toBeChecked()

   await checkbox.uncheck()
   await expect.poll(() => harness.evaluate(async () =>
      (await dbCtx.accountDeck.all('acct1')).map(deck => deck.isSelected))).toEqual([false, false])
   await expect(checkbox).not.toBeChecked()

   await harness.locator('#deck-deck01 input[type="checkbox"]').check()
   await expect.poll(() => checkbox.evaluate(input => input.indeterminate)).toBe(true)
})

test('subject collapse state persists per student across reloads', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [
         { id: 'acct1', name: 'First' },
         { id: 'acct2', name: 'Second' }
      ],
      subjects: [{ id: 'science', name: 'Science' }],
      decks: [{ id: 'deck01', title: 'Alpha', subjectId: 'science' }],
      links: [
         { accountId: 'acct1', deckId: 'deck01' },
         { accountId: 'acct2', deckId: 'deck01' }
      ],
      selectedAccountId: 'acct1'
   })

   const group = harness.locator('[data-subject-id="science"]')
   await group.locator('.subject-toggle').click()
   await expect(group.locator('.subject-toggle')).toHaveAttribute('aria-expanded', 'false')
   await expect(group.locator('.subject-decks')).toBeHidden()
   await expect.poll(() => harness.evaluate(async () =>
      (await dbCtx.account.byId('acct1')).settings.subjectStates.science.expanded)).toBe(false)

   await harness.reload()
   await harness.locator('.deck-list').waitFor()
   await expect(harness.locator('[data-subject-id="science"] .subject-toggle')).toHaveAttribute('aria-expanded', 'false')
   await expect(harness.locator('[data-subject-id="science"] .subject-decks')).toBeHidden()

   await harness.evaluate(() => dbCtx.metadata.setSelectedAccountId('acct2'))
   await harness.reload()
   await harness.locator('.deck-list').waitFor()
   await expect(harness.locator('[data-subject-id="science"] .subject-toggle')).toHaveAttribute('aria-expanded', 'true')

   await harness.evaluate(() => dbCtx.metadata.setSelectedAccountId('acct1'))
   await harness.reload()
   await harness.locator('.deck-list').waitFor()
   await expect(harness.locator('[data-subject-id="science"] .subject-toggle')).toHaveAttribute('aria-expanded', 'false')
})

test('rename rejects duplicate names and accepts a unique name', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [{ id: 'acct1', name: 'Student' }],
      subjects: [
         { id: 'biology', name: 'Biology' },
         { id: 'chemistry', name: 'Chemistry' }
      ],
      decks: [
         { id: 'deck01', title: 'Cells', subjectId: 'biology' },
         { id: 'deck02', title: 'Bonds', subjectId: 'chemistry' }
      ],
      links: [
         { accountId: 'acct1', deckId: 'deck01' },
         { accountId: 'acct1', deckId: 'deck02' }
      ],
      selectedAccountId: 'acct1'
   })

   await harness.locator('[data-subject-id="biology"] .subject-rename').click()
   const input = harness.locator('.subject-name-input')
   await input.fill('cHeMiStRy')
   await input.press('Enter')
   await expect(harness.locator('#msg-cntr .err').last()).toContainText('already exists')
   await expect(input).toBeVisible()

   await input.fill('Life Science')
   await input.press('Enter')
   await expect(harness.locator('[data-subject-id="biology"] .subject-title')).toHaveText('Life Science')
   await expect.poll(() => harness.evaluate(async () =>
      (await dbCtx.subject.get('biology')).name)).toBe('Life Science')
})

test('deleting a subject confirms, then ungroups decks without deleting them', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [
         { id: 'acct1', name: 'First' },
         { id: 'acct2', name: 'Second' }
      ],
      subjects: [{ id: 'science', name: 'Science' }],
      decks: [
         { id: 'deck01', title: 'Alpha', subjectId: 'science' },
         { id: 'deck02', title: 'Beta', subjectId: 'science' }
      ],
      links: [
         { accountId: 'acct1', deckId: 'deck01' },
         { accountId: 'acct2', deckId: 'deck02' }
      ],
      selectedAccountId: 'acct1'
   })

   await harness.locator('[data-subject-id="science"] .subject-delete').click()
   await expect(harness.locator('#modal-bg .modal.choice')).toBeVisible()
   await harness.locator('#modal-bg [data-value="delete"]').click()
   await expect(harness.locator('.subject-group')).toHaveCount(0)
   const result = await harness.evaluate(async () => ({
      subject: await dbCtx.subject.get('science'),
      decks: await Promise.all(['deck01', 'deck02'].map(id => dbCtx.deck.get(id)))
   }))
   expect(result.subject).toBeUndefined()
   expect(result.decks.map(deck => deck.subjectId)).toEqual([null, null])
   expect(result.decks.map(deck => deck.title)).toEqual(['Alpha', 'Beta'])
})

test('deck modal creates subjects, assigns existing ones, reuses names, and ungroups on edit', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [{ id: 'acct1', name: 'Student' }],
      subjects: [],
      decks: [],
      links: [],
      selectedAccountId: 'acct1'
   })

   await harness.locator('#add-deck-btn').click()
   await harness.locator('#deck-title').fill('Plain deck')
   await harness.locator('.modal-btn.ok').click()
   await expect.poll(() => harness.evaluate(async () =>
      (await dbCtx.deck.getAll()).find(deck => deck.title === 'Plain deck')?.subjectId)).toBeNull()

   await harness.locator('#add-deck-btn').click()
   await harness.locator('#deck-title').fill('Biology deck')
   await harness.locator('#deck-subject').selectOption('__new_subject__')
   await harness.locator('#new-subject-name').fill('Biology')
   await harness.locator('.modal-btn.ok').click()
   await expect(harness.locator('#modal-bg')).toHaveCount(0)
   const biologyDeck = await harness.evaluate(async () =>
      (await dbCtx.deck.getAll()).find(deck => deck.title === 'Biology deck'))
   expect(biologyDeck.subjectId).toEqual(expect.any(String))

   await harness.locator('#add-deck-btn').click()
   const subjectOptions = await harness.locator('#deck-subject option').allTextContents()
   expect(subjectOptions).toEqual(['(none)', 'Biology', '+ New subject...'])
   await harness.locator('#deck-title').fill('Assigned deck')
   await harness.locator('#deck-subject').selectOption(biologyDeck.subjectId)
   await harness.locator('.modal-btn.ok').click()
   await expect(harness.locator('#modal-bg')).toHaveCount(0)
   const assignedDeck = await harness.evaluate(async () =>
      (await dbCtx.deck.getAll()).find(deck => deck.title === 'Assigned deck'))
   expect(assignedDeck.subjectId).toBe(biologyDeck.subjectId)

   await harness.locator('#add-deck-btn').click()
   await harness.locator('#deck-title').fill('Reused subject deck')
   await harness.locator('#deck-subject').selectOption('__new_subject__')
   await harness.locator('#new-subject-name').fill(' biology ')
   await harness.locator('.modal-btn.ok').click()
   await expect(harness.locator('#modal-bg')).toHaveCount(0)
   const reusedSubject = await harness.evaluate(async () => ({
      subjectCount: (await dbCtx.subject.all()).length,
      deck: (await dbCtx.deck.getAll()).find(deck => deck.title === 'Reused subject deck')
   }))
   expect(reusedSubject.subjectCount).toBe(1)
   expect(reusedSubject.deck.subjectId).toBe(biologyDeck.subjectId)

   await harness.locator(`#deck-${biologyDeck.id} > div:nth-child(2)`).click()
   await harness.locator('#deck-' + biologyDeck.id + ' .deck-details').click()
   await expect(harness.locator('#deck-subject')).toHaveValue(biologyDeck.subjectId)
   await harness.locator('#deck-subject').selectOption('')
   await harness.locator('.modal-btn.ok').click()
   await expect(harness.locator('#modal-bg')).toHaveCount(0)
   await expect.poll(() => harness.evaluate(async deckId =>
      (await dbCtx.deck.get(deckId)).subjectId, biologyDeck.id)).toBeNull()
})

test('grouped decks and the deck modal fit at mobile width', async ({ harness }) => {
   await seedFlashcards(harness, {
      accounts: [{ id: 'acct1', name: 'Student' }],
      subjects: [{ id: 'science', name: 'Science' }],
      decks: [{ id: 'deck01', title: 'Alpha', subjectId: 'science' }],
      links: [{ accountId: 'acct1', deckId: 'deck01', isSelected: true }],
      selectedAccountId: 'acct1'
   })
   await harness.setViewportSize({ width: 375, height: 812 })

   await harness.locator('#deck-deck01 > div:nth-child(2)').click()
   await expect(harness.locator('#deck-deck01 .deck-details')).toBeVisible()
   const pageFits = await harness.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth)
   expect(pageFits).toBe(true)

   await harness.locator('#add-deck-btn').click()
   await expect(harness.locator('.deck-modal')).toBeVisible()
   const modalFits = await harness.locator('.deck-modal').evaluate(modal =>
      modal.getBoundingClientRect().right <= window.innerWidth)
   expect(modalFits).toBe(true)
})

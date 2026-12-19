// Import / Export Page Implementation
page = {
   exportOptions: [
      { id: 'export-decks', label: 'Decks', checked: true },
      { id: 'export-quiz-history', label: 'Quiz History', checked: true },
      { id: 'export-mastery-data', label: 'Mastery Data', checked: true },
      { id: 'export-settings', label: 'Settings', checked: true }
   ],

   get element() {
      let ele = document.createElement('div')
      ele.id = 'page'

      let title = document.createElement('h1')
      title.innerText = 'Import / Export'
      ele.appendChild(title)

      let intro = document.createElement('p')
      intro.className = 'page-description'
      intro.innerText = 'Import or export your learning data for backup, transfer, or recovery.'
      ele.appendChild(intro)

      let container = document.createElement('div')
      container.className = 'import-export-container'
      container.appendChild(this.createExportSection())
      container.appendChild(this.createImportSection())
      ele.appendChild(container)

      return ele
   },

   async load() {
      this.updateExportBtnState()
      await this.updatePreview()
   },

   createSection(title, description, contentCreator) {
      let section = document.createElement('div')
      section.className = 'ie-section'

      let header = document.createElement('div')
      header.className = 'ie-section-header'

      let titleElement = document.createElement('h2')
      titleElement.className = 'ie-section-title'
      titleElement.innerText = title
      header.appendChild(titleElement)

      let descriptionElement = document.createElement('p')
      descriptionElement.className = 'ie-section-description'
      descriptionElement.innerText = description
      header.appendChild(descriptionElement)

      section.appendChild(header)

      let content = document.createElement('div')
      content.className = 'ie-section-content'
      contentCreator(content)
      section.appendChild(content)

      return section
   },

   //#region Export

   createExportSection() {
      return this.createSection(
         'Export Flashcards',
         'Export your flashcards to a JSON file. You can choose to export all decks or only selected ones.',
         (content) => {
            const left = document.createElement('div')
            left.className = 'ie-left'

            const controls = document.createElement('div')
            controls.className = 'export-controls'

            const checkboxes = document.createElement('div')
            checkboxes.className = 'export-options'
            this.exportOptions.forEach(opt => {
               const wrapper = document.createElement('label')
               wrapper.className = 'export-option'
               const cb = document.createElement('input')
               cb.type = 'checkbox'
               cb.id = opt.id
               cb.checked = opt.checked
               cb.addEventListener('change', async () => {
                  this.updateExportBtnState()
                  await this.updatePreview()
               })
               wrapper.appendChild(cb)
               wrapper.appendChild(document.createTextNode(opt.label))
               checkboxes.appendChild(wrapper)
            })
            controls.appendChild(checkboxes)

            const preview = document.createElement('div')
            preview.id = 'export-preview'
            controls.appendChild(preview)

            left.appendChild(controls)
            content.appendChild(left)

            const right = document.createElement('div')
            right.className = 'ie-right'

            const exportBtn = document.createElement('button')
            exportBtn.className = 'action-button secondary'
            exportBtn.innerText = 'Export Data'
            exportBtn.id = 'export-data'
            exportBtn.addEventListener('click', (e) => {
               if (exportBtn.disabled) {
                  e.preventDefault()
                  e.stopPropagation()
                  return
               }
               this.exportData()
            })
            right.appendChild(exportBtn)
            content.appendChild(right)
         }
      )
   },

   updateExportBtnState() {
      const exportBtn = document.getElementById('export-data')
      if (!exportBtn) return
      const anyChecked = this.exportOptions.some(opt => document.getElementById(opt.id)?.checked)
      exportBtn.disabled = !anyChecked
   },

   async updatePreview() {
      const preview = document.getElementById('export-preview')
      if (!preview) return

      const decksChecked = document.getElementById('export-decks')?.checked
      const quizChecked = document.getElementById('export-quiz-history')?.checked
      const masteryChecked = document.getElementById('export-mastery-data')?.checked
      const settingsChecked = document.getElementById('export-settings')?.checked

      // Decks and cards
      let deckCount = stateMgr.decks?.length || 0
      let cardCount = 0
      if (stateMgr.decks && deckCount > 0) {
         let cardsArrays = await Promise.all(stateMgr.decks.map(deck => dbCtx.card.byDeckId(deck.deckId)))
         cardCount = cardsArrays.reduce((sum, arr) => sum + (arr?.length || 0), 0)
      }

      // Quizzes and answers
      let quizCount = 0
      let answerCount = 0
      if (stateMgr.account?.id) {
         try {
            const quizzes = await dbCtx.quiz.allForAccount(stateMgr.account.id)
            const answers = await dbCtx.questionAnswer.allForAccount(stateMgr.account.id)
            quizCount = quizzes.length
            answerCount = answers.length
         } catch (e) {
            quizCount = '?'
            answerCount = '?'
         }
      }

      // Mastered cards
      let mastered = 0
      if (stateMgr.decks) {
         mastered = stateMgr.decks.reduce((sum, deck) => sum + (deck.masteredCardIds?.length || 0), 0)
      }

      preview.innerHTML = ''
      const heading = document.createElement('strong')
      heading.innerText = 'Export Preview:'
      preview.appendChild(heading)
      preview.appendChild(this.previewLine(`Decks: ${deckCount}, Cards: ${cardCount}`, decksChecked))
      preview.appendChild(this.previewLine(`Quizzes: ${quizCount}, Answers: ${answerCount}`, quizChecked))
      preview.appendChild(this.previewLine(`Mastered Cards: ${mastered}`, masteryChecked))
      preview.appendChild(this.previewLine(settingsChecked ? 'Settings: Included' : 'Settings: Excluded', settingsChecked))
   },

   previewLine(text, included) {
      const line = document.createElement('div')
      line.className = 'preview-line'
      if (!included) line.classList.add('excluded')
      line.innerText = text
      return line
   },

   async exportData() {
      try {
         messageCenter.addInfo('Exporting data...')
         const accountId = stateMgr.account.id
         const decksChecked = document.getElementById('export-decks')?.checked
         const quizChecked = document.getElementById('export-quiz-history')?.checked
         const masteryChecked = document.getElementById('export-mastery-data')?.checked
         const settingsChecked = document.getElementById('export-settings')?.checked

         const exportData = {
            exportDate: new Date().toISOString(),
            accountName: stateMgr.account.name,
            decks: [],
            quizHistory: [],
            questionAnswers: [],
            masteryData: [],
            settings: {}
         }
         if (decksChecked) {
            // dbCtx.card.byDeckId already excludes soft-deleted cards, matching the preview count.
            exportData.decks = await Promise.all((stateMgr.decks ?? []).map(async deck => {
               const cards = await dbCtx.card.byDeckId(deck.deckId)
               return {
                  deckId: deck.deckId,
                  title: deck.title,
                  cards: cards.map(card => ({
                     id: card.id,
                     shortPhrase: card.shortPhrase,
                     phrase: card.phrase,
                     answer: card.answer
                  }))
               }
            }))
         }
         if (quizChecked) {
            exportData.quizHistory = await dbCtx.quiz.allForAccount(accountId)
            exportData.questionAnswers = await dbCtx.questionAnswer.allForAccount(accountId)
         }
         if (masteryChecked) {
            exportData.masteryData = stateMgr.decks ? stateMgr.decks.map(deck => ({
               deckId: deck.deckId,
               deckTitle: deck.title,
               masteredCardIds: deck.masteredCardIds
            })) : []
         }
         if (settingsChecked) {
            exportData.settings = stateMgr.account.settings
         }

         const dataStr = JSON.stringify(exportData, null, 2)
         const dataBlob = new Blob([dataStr], { type: 'application/json' })

         const link = document.createElement('a')
         link.href = URL.createObjectURL(dataBlob)
         link.download = `flashcards-data-${stateMgr.account.name}-${new Date().toISOString().split('T')[0]}.json`
         document.body.appendChild(link)
         link.click()
         document.body.removeChild(link)

         messageCenter.addInfo('Export complete! Your selected data has been downloaded.')
      } catch (error) {
         console.error('Error exporting data:', error)
         messageCenter.addError('Failed to export data. Please try again.')
      }
   },

   //#endregion

   //#region Import

   createImportSection() {
      return this.createSection(
         'Import Flashcards',
         'Select a previously exported JSON file to restore your flashcards, quizzes, and settings.',
         (content) => {
            const left = document.createElement('div')
            left.className = 'ie-left'

            const fileInput = document.createElement('input')
            fileInput.type = 'file'
            fileInput.accept = '.json,application/json'
            fileInput.id = 'import-file'
            fileInput.className = 'hidden'
            left.appendChild(fileInput)

            const importFeedback = document.createElement('div')
            importFeedback.id = 'import-feedback'
            importFeedback.className = 'import-feedback'
            left.appendChild(importFeedback)

            content.appendChild(left)

            const right = document.createElement('div')
            right.className = 'ie-right'

            const importBtn = document.createElement('button')
            importBtn.className = 'action-button secondary'
            importBtn.innerText = 'Import Data'
            importBtn.id = 'import-data'
            importBtn.addEventListener('click', () => {
               fileInput.value = ''
               this.setImportFeedback('')
               fileInput.click()
            })
            right.appendChild(importBtn)
            content.appendChild(right)

            fileInput.addEventListener('change', () => {
               if (!fileInput.files.length) return
               this.importFile(fileInput.files[0])
            })
         }
      )
   },

   setImportFeedback(text, status = null) {
      const feedback = document.getElementById('import-feedback')
      if (!feedback) return
      feedback.textContent = text
      feedback.classList.remove('error', 'success')
      if (status) feedback.classList.add(status)
   },

   importFile(file) {
      const reader = new FileReader()
      reader.onload = (e) => {
         let data
         try {
            data = JSON.parse(e.target.result)
         } catch (err) {
            this.setImportFeedback('Error: Invalid JSON file.', 'error')
            return
         }
         this.importData(data)
      }
      reader.readAsText(file)
   },

   importData(data) {
      const hasDecks = Array.isArray(data.decks)
      const hasQuiz = Array.isArray(data.quizHistory) || Array.isArray(data.quizzes)
      const hasMastery = Array.isArray(data.masteryData)
      const hasSettings = typeof data.settings === 'object'
      if (!hasDecks && !hasQuiz && !hasMastery && !hasSettings) {
         this.setImportFeedback('Error: File does not contain recognizable flashcard data.', 'error')
         return
      }

      const overwrite = window.confirm('Do you want to overwrite your current data with the imported file? Click Cancel to merge instead.')

      try {
         if (overwrite) {
            if (hasDecks) stateMgr.decks = data.decks
            if (hasQuiz) stateMgr.quizHistory = data.quizHistory || data.quizzes
            if (hasMastery) stateMgr.masteryData = data.masteryData
            if (hasSettings) stateMgr.account.settings = data.settings
         } else {
            if (hasDecks) stateMgr.decks = [...(stateMgr.decks || []), ...data.decks]
            if (hasQuiz) stateMgr.quizHistory = [...(stateMgr.quizHistory || []), ...(data.quizHistory || data.quizzes || [])]
            if (hasMastery) stateMgr.masteryData = [...(stateMgr.masteryData || []), ...data.masteryData]
            if (hasSettings) Object.assign(stateMgr.account.settings, data.settings)
         }
         this.setImportFeedback('Import successful!', 'success')
      } catch (err) {
         console.error('Error importing data:', err)
         this.setImportFeedback('Error importing data.', 'error')
      }
   }

   //#endregion
}

// Import / Export Page Implementation
page = {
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
      await this.buildDeckPicker()
      this.toggleDeckPicker()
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
         'Export',
         'Download a JSON file. Choose a full backup of every student for moving to another device, or just a set of decks to share.',
         (content) => {
            const left = document.createElement('div')
            left.className = 'ie-left'

            const controls = document.createElement('div')
            controls.className = 'export-controls'

            const modes = document.createElement('div')
            modes.className = 'export-modes'
            modes.appendChild(this.createModeOption('full', 'Everything',
               "Every student's decks, progress, and settings. Restoring this file replaces all data on the target device."))
            modes.appendChild(this.createModeOption('decks', 'Decks only',
               'Selected decks and their cards. No student data. Use this to share decks or move them to another student.'))
            controls.appendChild(modes)

            const picker = document.createElement('div')
            picker.id = 'deck-picker'
            picker.className = 'deck-picker hidden'
            controls.appendChild(picker)

            const preview = document.createElement('div')
            preview.id = 'export-preview'
            controls.appendChild(preview)

            left.appendChild(controls)
            content.appendChild(left)

            const right = document.createElement('div')
            right.className = 'ie-right'

            const exportBtn = document.createElement('button')
            exportBtn.className = 'action-button secondary'
            exportBtn.innerText = 'Export'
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

   createModeOption(value, label, description) {
      const wrapper = document.createElement('label')
      wrapper.className = 'export-mode'
      const radio = document.createElement('input')
      radio.type = 'radio'
      radio.name = 'export-mode'
      radio.id = `export-mode-${value}`
      radio.value = value
      radio.checked = value === 'full'
      radio.addEventListener('change', async () => {
         this.toggleDeckPicker()
         this.updateExportBtnState()
         await this.updatePreview()
      })
      const text = document.createElement('div')
      const title = document.createElement('div')
      title.className = 'export-mode-title'
      title.innerText = label
      const desc = document.createElement('div')
      desc.className = 'export-mode-description'
      desc.innerText = description
      text.appendChild(title)
      text.appendChild(desc)
      wrapper.appendChild(radio)
      wrapper.appendChild(text)
      return wrapper
   },

   get exportMode() {
      return document.querySelector('input[name="export-mode"]:checked')?.value ?? 'full'
   },

   get selectedDeckIds() {
      return [...document.querySelectorAll('#deck-picker input[data-deck-id]:checked')].map(cb => cb.dataset.deckId)
   },

   toggleDeckPicker() {
      document.getElementById('deck-picker')?.classList.toggle('hidden', this.exportMode !== 'decks')
   },

   async buildDeckPicker() {
      const picker = document.getElementById('deck-picker')
      if (!picker) return
      picker.innerHTML = ''

      const decks = stateMgr.decks ?? []
      if (decks.length === 0) {
         const empty = document.createElement('div')
         empty.className = 'deck-picker-empty'
         empty.innerText = 'This student has no decks to export.'
         picker.appendChild(empty)
         return
      }

      const counts = await Promise.all(decks.map(d => dbCtx.card.byDeckId(d.deckId).then(c => c.length)))

      const header = document.createElement('label')
      header.className = 'deck-picker-row deck-picker-all'
      const all = document.createElement('input')
      all.type = 'checkbox'
      all.id = 'deck-picker-select-all'
      all.checked = true
      all.addEventListener('change', async () => {
         picker.querySelectorAll('input[data-deck-id]').forEach(cb => { cb.checked = all.checked })
         this.updateExportBtnState()
         await this.updatePreview()
      })
      header.appendChild(all)
      header.appendChild(document.createTextNode('Select all'))
      picker.appendChild(header)

      decks.forEach((deck, i) => {
         const row = document.createElement('label')
         row.className = 'deck-picker-row'
         const cb = document.createElement('input')
         cb.type = 'checkbox'
         cb.dataset.deckId = deck.deckId
         cb.checked = true
         cb.addEventListener('change', async () => {
            all.checked = [...picker.querySelectorAll('input[data-deck-id]')].every(x => x.checked)
            this.updateExportBtnState()
            await this.updatePreview()
         })
         const title = document.createElement('span')
         title.className = 'deck-picker-title'
         title.innerText = deck.title
         const count = document.createElement('span')
         count.className = 'deck-picker-count'
         count.innerText = `${counts[i]} card${counts[i] === 1 ? '' : 's'}`
         row.appendChild(cb)
         row.appendChild(title)
         row.appendChild(count)
         picker.appendChild(row)
      })
   },

   updateExportBtnState() {
      const exportBtn = document.getElementById('export-data')
      if (!exportBtn) return
      exportBtn.disabled = this.exportMode === 'decks' && this.selectedDeckIds.length === 0
   },

   async updatePreview() {
      const preview = document.getElementById('export-preview')
      if (!preview) return
      preview.innerHTML = ''
      const heading = document.createElement('strong')
      heading.innerText = 'Export preview:'
      preview.appendChild(heading)

      if (this.exportMode === 'full') {
         const c = await dbCtx.exporter.counts()
         preview.appendChild(this.previewLine(`Students: ${c.accounts}`))
         preview.appendChild(this.previewLine(`Decks: ${c.decks}, Cards: ${c.cards}`))
         preview.appendChild(this.previewLine(`Quizzes: ${c.quizzes}, Answers: ${c.questionAnswers}`))
         return
      }

      const ids = this.selectedDeckIds
      let cardCount = 0
      if (ids.length) {
         const arrays = await Promise.all(ids.map(id => dbCtx.card.byDeckId(id)))
         cardCount = arrays.reduce((n, a) => n + a.length, 0)
      }
      preview.appendChild(this.previewLine(`Decks: ${ids.length}, Cards: ${cardCount}`))
      preview.appendChild(this.previewLine('No student data is included.'))
   },

   previewLine(text) {
      const line = document.createElement('div')
      line.className = 'preview-line'
      line.innerText = text
      return line
   },

   async exportData() {
      try {
         messageCenter.addInfo('Exporting data...')
         const date = new Date().toISOString().split('T')[0]
         let data, filename
         if (this.exportMode === 'full') {
            data = await dbCtx.exporter.fullBackup()
            filename = `flashcards-backup-${date}.json`
         } else {
            data = await dbCtx.exporter.decks(this.selectedDeckIds)
            filename = `flashcards-decks-${date}.json`
         }

         const dataBlob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
         const link = document.createElement('a')
         link.href = URL.createObjectURL(dataBlob)
         link.download = filename
         document.body.appendChild(link)
         link.click()
         document.body.removeChild(link)

         messageCenter.addInfo('Export complete! Your file has been downloaded.')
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

const stores = {
   ACCOUNT: "account",
   ACCOUNT_DECK: "accountDeck",
   METADATA: "metaData",
   CARD: "card",
   QUESTION_ANSWER: "questionAnswer",
   QUIZ: "quiz",
   DECK: "deck",
   SUBJECT: "subject"
}

// Bump together with a new onupgradeneeded rung. Export files record this as
// schemaVersion so import can migrate or reject files from other app versions.
const DB_VERSION = 5;

let db;
const request = indexedDB.open("ignyos.flashcards", DB_VERSION);

request.onupgradeneeded = function(event) {
   // Use a local reference here. `db` is only published in onsuccess, after the
   // version-change transaction commits; otherwise ensureDbReady() can resolve
   // while the upgrade is still running and the first transaction throws
   // "A version change transaction is running".
   const db = event.target.result;
   const oldVersion = event.oldVersion;

   // Migration: Drop entire database if version is less than 2
   if (oldVersion < 2 && oldVersion > 0) {
      // Delete all existing object stores (cleaner than iterating)
      for (const storeName of db.objectStoreNames) {
         db.deleteObjectStore(storeName);
      }
   }

   // Migration v4: QuestionAnswer.id changed from an ISO timestamp to a random
   // key, with the timestamp moved to `answeredAt`. Pre-release data only, so
   // drop the store rather than rewrite records; it is recreated below.
   if (oldVersion < 4 && oldVersion > 0 && db.objectStoreNames.contains(stores.QUESTION_ANSWER)) {
      db.deleteObjectStore(stores.QUESTION_ANSWER);
   }

   // Create object stores only if they don't exist
   if (!db.objectStoreNames.contains(stores.ACCOUNT)) {
      const accountStore = db.createObjectStore(stores.ACCOUNT, { keyPath: "id" });
      accountStore.createIndex("name", "name", { unique: true });
   }

   if (!db.objectStoreNames.contains(stores.ACCOUNT_DECK)) {
      const accountDeckStore = db.createObjectStore(stores.ACCOUNT_DECK, { keyPath: ["accountId", "deckId"] });
      accountDeckStore.createIndex("accountId", "accountId", { unique: false });
   }

   if (!db.objectStoreNames.contains(stores.METADATA)) {
      const metaDataStore = db.createObjectStore(stores.METADATA, { keyPath: "id" });
      metaDataStore.add({ id: 1, selectedAccountId: '' });
   }

   if (!db.objectStoreNames.contains(stores.CARD)) {
      const cardStore = db.createObjectStore(stores.CARD, { keyPath: "id" });
      cardStore.createIndex("deckId", "deckId", { unique: false });
   }

   if (!db.objectStoreNames.contains(stores.QUESTION_ANSWER)) {
      const questionAnswerStore = db.createObjectStore(stores.QUESTION_ANSWER, { keyPath: "id" });
      questionAnswerStore.createIndex("compsiteIndex", ["accountId", "quizId"], { unique: false });
   }

   if (!db.objectStoreNames.contains(stores.QUIZ)) {
      const quizStore = db.createObjectStore(stores.QUIZ, { keyPath: "id" });
      quizStore.createIndex("accountId", "accountId", { unique: false });
   }

   if (!db.objectStoreNames.contains(stores.DECK)) {
      const deckStore = db.createObjectStore(stores.DECK, { keyPath: "id" });
   }

   if (!db.objectStoreNames.contains(stores.SUBJECT)) {
      const subjectStore = db.createObjectStore(stores.SUBJECT, { keyPath: "id" });
      subjectStore.createIndex("nameKey", "nameKey", { unique: true });
   }
};

request.onsuccess = function(event) {
   db = event.target.result;
};

request.onerror = function(event) {
  console.error("Database error: ", event.target.errorCode);
};

function getObjectStore(storeName, mode) {
   const transaction = db.transaction(storeName, mode);
   return transaction.objectStore(storeName);
}

function normalizeSubjectName(name) {
   if (typeof name !== "string" || !name.trim()) {
      throw new TypeError("Subject name cannot be blank.");
   }
   return name.trim();
}

function subjectRecord(subject) {
   const model = subject instanceof Subject ? subject : new Subject(subject);
   const name = normalizeSubjectName(model.name);
   return { ...model, name, nameKey: name.toLowerCase() };
}

function ensureDbReady() {
   return new Promise((resolve, reject) => {
      if (db) {
         resolve();
      } else {
         const interval = setInterval(() => {
            if (db) {
               clearInterval(interval);
               resolve();
            }
         }, 100);
      }
   });
}

const dbCtx = {
   account: {
      async byName(name) {
         try {
            const store = getObjectStore(stores.ACCOUNT, "readonly");
            const index = store.index("name");
            const request = index.get(name);
            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  if (event.target.result) {
                     resolve(event.target.result);
                  } else {
                     reject("Account not found");
                  }
               };
               request.onerror = function(event) {
                  reject("Account not found");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async exists(name) {
         try {
            await this.byName(name);
            return true;
         } catch (error) {
            return false;
         }
      },
      async add(account) {
         try {
            const store = getObjectStore(stores.ACCOUNT, "readwrite");
            const request = store.add(account);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Account not added");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async byId(id) {
         try {
            const store = getObjectStore(stores.ACCOUNT, "readonly");
            const request = store.get(id);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  if (event.target.result) {
                     resolve(event.target.result);
                  } else {
                     reject("Account not found");
                  }
               };
               request.onerror = function(event) {
                  reject("Account not found");
               };
            });
         } catch (error) {
            console.error(error)
         }
      },
      async current() {
         try {
            const metaDataStore = getObjectStore(stores.METADATA, "readonly");
            const metaDataRequest = metaDataStore.get(1);

            const metaData = await new Promise((resolve, reject) => {
               metaDataRequest.onsuccess = function(event) {
                  resolve(event.target.result);
               };
               metaDataRequest.onerror = function(event) {
                  reject("MetaData not found");
               };
            });

            const accountStore = getObjectStore(stores.ACCOUNT, "readonly");
            const accountRequest = accountStore.get(metaData.selectedAccountId);

            return await new Promise((resolve, reject) => {
               accountRequest.onsuccess = function(event) {
                  resolve(event.target.result);
               };
               accountRequest.onerror = function(event) {
                  reject("Selected account not found");
               };
            });
         } catch (error) {
            console.error(error);
            return new Account();
         }
      },
      async all() {
         try {
            const accountStore = getObjectStore(stores.ACCOUNT, "readonly");
            const accountRequest = accountStore.getAll();

            return await new Promise((resolve, reject) => {
               accountRequest.onsuccess = function(event) {
                  // Map the results to Account objects.
                  // This allows for an easy way to migrate the account class definition.
                  resolve(event.target.result.map(data => new Account(data)));
               };
               accountRequest.onerror = function(event) {
                  reject("Selected account not found");
               };
            });
         } catch (error) {
            console.error(error);
            throw error;
         }
      },
      async delete(accountId) {
         try {
            const store = getObjectStore(stores.ACCOUNT, "readwrite");
            const request = store.delete(accountId);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Account not deleted");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async update(account) {
         try {
            const store = getObjectStore(stores.ACCOUNT, "readwrite");
            const request = store.put(account);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Account not updated");
               };
            });
         } catch (error) {
            console.error(error);
         }
      }
   },
   accountDeck: {
      async list(accountId) {
         try {
            const accountDecks = await this.all(accountId);
            const decks = await dbCtx.deck.all(accountId);

            return accountDecks.map(accountDeck => {
               const deck = decks.find(deck => deck.id === accountDeck.deckId);
               return new DeckListItem(accountDeck, deck);
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      async all(acctId) {
         try {
            const store = getObjectStore(stores.ACCOUNT_DECK, "readonly");
            const index = store.index("accountId");
            const request = index.getAll(acctId);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  // Map the results to AccountDeck objects to ensure proper deserialization
                  resolve(event.target.result.map(data => new AccountDeck(data)));
               };

               request.onerror = function(event) {
                  resolve([]);
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      async add(accountDeck) {
         try {
            const store = getObjectStore(stores.ACCOUNT_DECK, "readwrite");
            const request = store.add(accountDeck);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("AccountDeck not added");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async addOrUpdate(accountDeck) {
         try {
            const store = getObjectStore(stores.ACCOUNT_DECK, "readwrite");
            const request = store.put(accountDeck); // Use put() to handle duplicates

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("AccountDeck not added or updated");
               };
            });
         } catch (error) {
            console.error(error);
            throw error;
         }
      },
      async update(accountDeck) {
         try {
            const store = getObjectStore(stores.ACCOUNT_DECK, "readwrite");
            const request = store.put(accountDeck);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("AccountDeck not updated");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async delete(accountId, deckId) {
         try {
            const store = getObjectStore(stores.ACCOUNT_DECK, "readwrite");
            const index = store.index("accountId");
            const request = index.openCursor(IDBKeyRange.only(accountId));

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const cursor = event.target.result;
                  if (cursor) {
                     if (cursor.value.deckId === deckId) {
                        const deleteRequest = cursor.delete();
                        deleteRequest.onsuccess = function() {
                           resolve();
                        };
                        deleteRequest.onerror = function() {
                           reject("Failed to delete the record");
                        };
                     } else {
                        cursor.continue();
                     }
                  } else {
                     reject("AccountDeck not found");
                  }
               };

               request.onerror = function(event) {
                  reject("AccountDeck not found");
               };
            });
         } catch (error) {
            console.error(error);
         }
      }
   },
   metadata: {
      async get() {
         try {
            const store = getObjectStore(stores.METADATA, "readonly");
            const request = store.get(1);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(event.target.result);
               };

               request.onerror = function(event) {
                  reject("Metadata not found");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async set(data) {
         try {
            const store = getObjectStore(stores.METADATA, "readwrite");
            const request = store.put(data);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Metadata not updated");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      /**
       * Gets the MetaData from the metadata store, then updates the selected account id.
       * @param {*} accountId The account id to set as the selected account.
       * @returns null
       */
      async setSelectedAccountId(accountId) {
         try {
            const store = getObjectStore(stores.METADATA, "readwrite");
            const request = store.get(1);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const metaData = event.target.result;
                  metaData.selectedAccountId = accountId;
                  const putRequest = store.put(metaData);
                  
                  putRequest.onsuccess = function() {
                     resolve();
                  };
                  
                  putRequest.onerror = function() {
                     reject("Failed to update selected account");
                  };
               };

               request.onerror = function() {
                  reject("Failed to get metadata");
               };
            });
         } catch (error) {
            console.error(error);
            throw error;
         }
      },
   },
   card: {
      /**
       * Only returns the cards that have not been deleted.
       * @param {*} deckId 
       * @returns 
       */
      async byDeckId(deckId) {
         if (!deckId) return [];
         try {
            const store = getObjectStore(stores.CARD, "readonly");
            const index = store.index("deckId");
            const request = index.getAll(deckId);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(event.target.result.filter(card => !card.deletedDate).sort((a, b) => a.shortPhrase.localeCompare(b.shortPhrase)));
               };

               request.onerror = function(event) {
                  resolve([]);
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      async get(id) {
         try {
            const store = getObjectStore(stores.CARD, "readonly");
            const request = store.get(id);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  if (event.target.result === undefined) {
                     resolve(false);
                  } else {
                     resolve(event.target.result);
                  }
               };

               request.onerror = function(event) {
                  resolve(false);
               };
            });
         } catch (error) {
            console.error(error);
            return new Card();
         }
      },
      async byIdArray(ids) {
         try {
            const store = getObjectStore(stores.CARD, "readonly");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const cards = event.target.result;
                  resolve(cards.filter(card => ids.includes(card.id)));
               };

               request.onerror = function(event) {
                  resolve([]);
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      async exists(id) {
         if (!id) return false;
         try {
            const resp = await this.get(id);
            return resp === false ? false : true;
         } catch (error) {
            return false;
         }
      },
      async add(card) {
         try {
            const store = getObjectStore(stores.CARD, "readwrite");
            const request = store.add(card);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Card not added");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async update(card) {
         try {
            const store = getObjectStore(stores.CARD, "readwrite");
            const request = store.put(new Card(card));

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(true);
               };

               request.onerror = function(event) {
                  reject("Card not updated");
               };
            });
         } catch (error) {
            console.error(error);
            throw error;
         }
      },

      async delete(cardId) {
         try {
            const store = getObjectStore(stores.CARD, "readwrite");
            const request = store.delete(cardId);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Card not deleted");
               };
            });
         } catch (error) {
            console.error(error);
            throw error;
         }
      }
   },
   questionAnswer: {
      /**
       * Returns all the QuestionAnswers for the given account
       * id where answeredAt >= the date filter.
       * @param {string} acctId 
       * @param {Date.toISOString} dateFilter ISO string; pass "" for no lower bound.
       */
      async byAccountId(acctId, dateFilter) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readonly");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const allAnswers = event.target.result;
                  const filteredAnswers = allAnswers.filter(answer => 
                     answer.accountId === acctId && 
                     answer.answeredAt >= dateFilter
                  );
                  resolve(filteredAnswers);
               };

               request.onerror = function(event) {
                  reject("Answers not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      
      /**
       * Returns all QuestionAnswers for the given quiz IDs
       * @param {string} acctId 
       * @param {string[]} quizIds 
       */
      async byQuizIds(acctId, quizIds) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readonly");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const allAnswers = event.target.result;
                  const filteredAnswers = allAnswers.filter(answer => 
                     answer.accountId === acctId && 
                     quizIds.includes(answer.quizId)
                  );
                  resolve(filteredAnswers);
               };

               request.onerror = function(event) {
                  reject("Answers not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      /**
       * Adds a QuestionAnswer, then prunes this account/card's history to the
       * mastery window and streak threshold.
       * @param {QuestionAnswer} answer
       * @param {AccountSettings} [settings] Settings to prune with. Defaults to the
       *    stored settings of `answer.accountId`, so callers outside the UI (import,
       *    seeding, tests) do not need `stateMgr`.
       */
      async add(answer, settings = null) {
         const store = getObjectStore(stores.QUESTION_ANSWER, "readwrite");
         const request = store.add(answer);

         return new Promise((resolve, reject) => {
            request.onsuccess = async function(event) {
               try {
                  const s = settings ?? (await dbCtx.account.byId(answer.accountId)).settings;
                  const masteryThreshold = s.masteryStreakCount;
                  const masteryWindowDays = s.masteryWindowDays;
                  const windowStart = new Date();
                  windowStart.setDate(windowStart.getDate() - masteryWindowDays);
                  const allAnswers = await dbCtx.questionAnswer.byAccountId(answer.accountId, "");
                  const cardAnswers = allAnswers.filter(a => a.cardId === answer.cardId)
                     .sort((a, b) => new Date(b.answeredAt) - new Date(a.answeredAt));
                  // Delete answers older than the mastery window
                  for (const oldAnswer of cardAnswers) {
                     if (new Date(oldAnswer.answeredAt) < windowStart) {
                        await dbCtx.questionAnswer.delete(oldAnswer.id);
                     }
                  }
                  // After pruning, if more than masteryThreshold remain, delete oldest beyond threshold
                  const recentAnswers = cardAnswers.filter(a => new Date(a.answeredAt) >= windowStart);
                  if (recentAnswers.length > masteryThreshold) {
                     const toDelete = recentAnswers.slice(masteryThreshold);
                     for (const oldAnswer of toDelete) {
                        await dbCtx.questionAnswer.delete(oldAnswer.id);
                     }
                  }
                  resolve();
               } catch (error) {
                  console.error("Answer added but pruning failed:", error);
                  reject(error);
               }
            };

            request.onerror = function(event) {
               reject(event.target.error ?? new Error("Answer not added"));
            };
         });
      },
      async delete(answerId) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readwrite");
            const request = store.delete(answerId);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Answer not deleted");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },

      /**
       * Delete all question answers for a specific account
       * @param {string} accountId 
       */
      async deleteAllForAccount(accountId) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readwrite");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const allAnswers = event.target.result;
                  const accountAnswers = allAnswers.filter(answer => answer.accountId === accountId);
                  let deleteCount = 0;
                  let totalCount = accountAnswers.length;

                  if (totalCount === 0) {
                     resolve();
                     return;
                  }

                  accountAnswers.forEach(answer => {
                     const deleteRequest = store.delete(answer.id);
                     deleteRequest.onsuccess = function() {
                        deleteCount++;
                        if (deleteCount === totalCount) {
                           resolve();
                        }
                     };
                     deleteRequest.onerror = function() {
                        reject("Failed to delete answer: " + answer.id);
                     };
                  });
               };

               request.onerror = function(event) {
                  reject("Failed to retrieve answers for account");
               };
            });
         } catch (error) {
            console.error('Error deleting all answers for account:', error);
            throw error;
         }
      },

      /**
       * Delete all question answers for a specific card
       * @param {string} accountId 
       * @param {string} cardId 
       */
      async deleteByCardId(accountId, cardId) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readwrite");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const allAnswers = event.target.result;
                  const cardAnswers = allAnswers.filter(answer => 
                     answer.accountId === accountId && answer.cardId === cardId
                  );
                  let deleteCount = 0;
                  let totalCount = cardAnswers.length;

                  if (totalCount === 0) {
                     resolve();
                     return;
                  }

                  cardAnswers.forEach(answer => {
                     const deleteRequest = store.delete(answer.id);
                     deleteRequest.onsuccess = function() {
                        deleteCount++;
                        if (deleteCount === totalCount) {
                           resolve();
                        }
                     };
                     deleteRequest.onerror = function() {
                        reject("Failed to delete answer for card: " + cardId);
                     };
                  });
               };

               request.onerror = function(event) {
                  reject("Failed to retrieve answers for card: " + cardId);
               };
            });
         } catch (error) {
            console.error('Error deleting answers for card:', error);
            throw error;
         }
      },

      /**
       * Get all question answers for a specific account without date filtering
       * @param {string} accountId 
       */
      async allForAccount(accountId) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readonly");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const allAnswers = event.target.result;
                  const filteredAnswers = allAnswers.filter(answer => answer.accountId === accountId);
                  resolve(filteredAnswers);
               };

               request.onerror = function(event) {
                  reject("Answers not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      }
   },
   quiz: {
      async byAccountId(acctId) {
         try {
            const store = getObjectStore(stores.QUIZ, "readonly");
            const index = store.index("accountId");
            const request = index.getAll(acctId);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const quizes = event.target.result;
                  resolve(quizes.map(quiz => new Quiz(quiz)));
               };

               request.onerror = function(event) {
                  reject("Quiz not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      /**
       * Get the current quiz for the account id. If there is a quiz with
       * the completedDate set to null, then return that quiz. Otherwise return the quiz with the most recent completedDate.
       * @param {*} acctId 
       */
      async latest(acctId) {
         try {
            const store = getObjectStore(stores.QUIZ, "readonly");
            const index = store.index("accountId");
            const request = index.getAll(acctId);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const quizzes = event.target.result;
                  if (quizzes.length === 0) {
                     resolve(false);
                  } else {
                     const openQuizzes = quizzes.filter(quiz => !quiz.completeDate);
                     if (openQuizzes.length > 0) {
                        resolve(new Quiz(openQuizzes[0]));
                     } else {
                        const sorted = quizzes.sort((a, b) => {
                           return a.completeDate.localeCompare(b.completeDate);
                        });
                        resolve(new Quiz(sorted[0]));
                     }
                  }
               };

               request.onerror = function(event) {
                  reject("Quiz not found");
               };
            });
         } catch (error) {
            console.error(error);
            return false;
         }
      },
      async create(acctId, questionCount, isQuick = true) {
         if (isQuick) {
            try {
               // Use the new mastery-aware quiz generation logic
               const cardIds = await this.generateQuickQuiz(acctId, questionCount)
               
               // If no cards are available, return false (maintains backward compatibility)
               if (cardIds.length === 0) {
                  return false
               }

               // Get the deck IDs for the selected cards
               const selectedDecks = await this._getSelectedAccountDecks(acctId)
               const deckIds = selectedDecks.map(deck => deck.deckId)
               
               // Create Quiz object with selected cards and decks
               const result = new Quiz({
                  accountId: acctId,
                  allCardIds: cardIds,
                  allDeckIds: deckIds
               })
                           
               // Persist the quiz to the database
               await this.add(result)
               
               return result
               
            } catch (error) {
               console.error('Error creating quiz:', error)
               return false
            }
         } else {
            // no logic for this yet.
            // this will handle a custom quiz generation strategy in the future.
            return false
         }
      },
      /**
       * Adds a Quiz, then prunes this account's completed quizzes older than the
       * stats history window.
       * @param {Quiz} quiz
       * @param {AccountSettings} [settings] Settings to prune with. Defaults to the
       *    stored settings of `quiz.accountId`.
       */
      async add(quiz, settings = null) {
         const store = getObjectStore(stores.QUIZ, "readwrite");
         const request = store.add(quiz);

         return new Promise((resolve, reject) => {
            request.onsuccess = async function(event) {
               try {
                  const s = settings ?? (await dbCtx.account.byId(quiz.accountId)).settings;
                  const statsHistoryDays = s.statsHistoryAgeInDays;
                  const cutoffDate = new Date();
                  cutoffDate.setDate(cutoffDate.getDate() - statsHistoryDays);
                  const allQuizzes = await dbCtx.quiz.byAccountId(quiz.accountId);
                  for (const oldQuiz of allQuizzes) {
                     if (oldQuiz.completeDate && new Date(oldQuiz.completeDate) < cutoffDate) {
                        await dbCtx.quiz.delete(oldQuiz.id);
                     }
                  }
                  resolve();
               } catch (error) {
                  console.error("Quiz added but pruning failed:", error);
                  reject(error);
               }
            };

            request.onerror = function(event) {
               reject(event.target.error ?? new Error("Quiz not added"));
            };
         });
      },
      async update(quiz) {
         try {
            const store = getObjectStore(stores.QUIZ, "readwrite");
            const request = store.put(quiz);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Quiz not updated");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async quit(acctId, quizId) {
         try {
            const store = getObjectStore(stores.QUIZ, "readwrite");
            const request = store.get(quizId);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const quiz = event.target.result;
                  if (quiz && quiz.accountId === acctId) {
                     quiz.completeDate = new Date().toISOString();
                     store.put(quiz);
                     resolve();
                  } else {
                     resolve(false);
                  }
               };

               request.onerror = function(event) {
                  reject("Quiz not found");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      /**
       * Finds all the QuestionAnswers for the given account id and quiz id. Then finds all the cards
       * based on the question ids from the QuestionAnswers. Then creates a CardListItem object for each
       * card and answer. Then returns the collection of CardListItem objects.
       * @param {string} accountId 
       * @param {string} quizId 
       * @returns {CardListItem[]}
       */
      async results(accountId, quizId) {
         try {
            const store = getObjectStore(stores.QUESTION_ANSWER, "readonly");
            const index = store.index("compsiteIndex");
            const request = index.getAll(IDBKeyRange.bound([accountId, quizId], [accountId, quizId]));

            return await new Promise((resolve, reject) => {
               request.onsuccess = async function(event) {
                  try {
                     const answers = event.target.result;
                     const cardIds = answers.map(answer => answer.cardId);
                     const cards = await dbCtx.card.byIdArray(cardIds);
                     const results = cards.map(card => {
                        const answer = answers.find(answer => answer.cardId === card.id);
                        return new CardListItem(card, answer);
                     });
                     resolve(results);
                  } catch (error) {
                     reject(error);
                  }
               };

               request.onerror = function(event) {
                  reject("Answers not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },
      async delete(quizId) {
         try {
            const store = getObjectStore(stores.QUIZ, "readwrite");
            const request = store.delete(quizId);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Quiz not deleted");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      /**
       * Generates a new quiz using the complex mastery-aware algorithm described in about.md
       * @param {string} accountId The account to generate quiz for
       * @param {number|null} questionCount Override default question count (uses account settings if null)
       * @returns {string[]} Array of card IDs for the quiz, or empty array if no questions available
       */
      async generateQuickQuiz(accountId, questionCount = null) {
         try {
            // Get account settings for configuration
            const account = await dbCtx.account.byId(accountId)
            if (!account) throw new Error('Account not found')
            
            const settings = account.settings
            const targetQuestionCount = questionCount || settings.defaultQuestionCount
            
            // Step 1: Get selected decks and load all cards
            const selectedDecks = await this._getSelectedAccountDecks(accountId)
            if (selectedDecks.length === 0) return []
            
            const allCards = await this._getAllCardsFromDecks(selectedDecks.map(d => d.deckId))
            if (allCards.length === 0) return []
            
            // Step 2: Filter out already mastered cards
            const filteredCards = this._filterOutMasteredCards(allCards, selectedDecks)
            if (filteredCards.length === 0) return []
            
            // Step 3: Load and filter QuestionAnswers by review cycle
            const reviewCutoffDate = new Date()
            reviewCutoffDate.setDate(reviewCutoffDate.getDate() - settings.reviewCycleDays)
            const recentQuestionAnswers = await this._getRecentQuestionAnswers(
               accountId, 
               filteredCards.map(c => c.id), 
               reviewCutoffDate
            )
            
            // Step 4: Detect newly mastered cards and update cache
            const newlyMasteredCardIds = this._detectNewlyMasteredCards(
               recentQuestionAnswers, 
               settings.masteryStreakCount,
               settings.masteryWindowDays
            )
            
            if (newlyMasteredCardIds.length > 0) {
               await this._updateMasteredCardsCache(selectedDecks, newlyMasteredCardIds)
            }
            
            const availableCards = filteredCards.filter(card => 
               !newlyMasteredCardIds.includes(card.id)
            )
            if (availableCards.length === 0) return []
            
            // Step 5 & 6: Prioritize and build quiz
            return this._buildQuizFromPrioritizedCards(
               availableCards, 
               recentQuestionAnswers, 
               targetQuestionCount,
               settings.reviewCycleDays
            )
            
         } catch (error) {
            console.error('Error generating quiz:', error)
            return []
         }
      },
      
      /**
       * Helper method to get selected AccountDeck objects for an account
       * @private
       */
      async _getSelectedAccountDecks(accountId) {
         const accountDecks = await dbCtx.accountDeck.list(accountId)
         return accountDecks.filter(deck => deck.isSelected)
      },
      
      /**
       * Helper method to get all cards from specified deck IDs
       * @private
       */
      async _getAllCardsFromDecks(deckIds) {
         const store = getObjectStore(stores.CARD, "readonly")
         const request = store.getAll()
         
         return await new Promise((resolve, reject) => {
            request.onsuccess = function(event) {
               const cards = event.target.result
               resolve(cards.filter(card => 
                  deckIds.includes(card.deckId) && !card.deletedDate
               ))
            }
            
            request.onerror = function(event) {
               reject("Cards not found")
            }
         })
      },
      
      /**
       * Helper method to filter out cards that are already mastered
       * @private
       */
      _filterOutMasteredCards(cards, accountDecks) {
         const masteredCardIds = new Set()
         
         // Collect all mastered card IDs from all selected decks
         accountDecks.forEach(deck => {
            if (deck.masteredCardIds && deck.masteredCardIds.length > 0) {
               deck.masteredCardIds.forEach(cardId => masteredCardIds.add(cardId))
            }
         })
         
         return cards.filter(card => !masteredCardIds.has(card.id))
      },
      
      /**
       * Helper method to get recent QuestionAnswers within review cycle
       * @private
       */
      async _getRecentQuestionAnswers(accountId, cardIds, cutoffDate) {
         const store = getObjectStore(stores.QUESTION_ANSWER, "readonly")
         const index = store.index("compsiteIndex")
         
         return await new Promise((resolve, reject) => {
            const answers = []
            const request = index.openCursor()
            
            request.onsuccess = function(event) {
               const cursor = event.target.result
               if (cursor) {
                  const answer = cursor.value
                  if (answer.accountId === accountId && 
                      cardIds.includes(answer.cardId) &&
                      new Date(answer.answeredAt) >= cutoffDate) {
                     answers.push(answer)
                  }
                  cursor.continue()
               } else {
                  resolve(answers)
               }
            }
            
            request.onerror = function(event) {
               reject("Question answers not found")
            }
         })
      },
      
      /**
       * Helper method to detect newly mastered cards using mastery window logic
       * @private
       */
      _detectNewlyMasteredCards(questionAnswers, masteryStreakCount, masteryWindowDays) {
         const newlyMasteredCardIds = []
         const masteryWindowMs = masteryWindowDays * 24 * 60 * 60 * 1000
         
         // Group answers by card ID
         const answersByCard = {}
         questionAnswers.forEach(answer => {
            if (!answersByCard[answer.cardId]) {
               answersByCard[answer.cardId] = []
            }
            answersByCard[answer.cardId].push(answer)
         })
         
         // Check each card for mastery
         Object.keys(answersByCard).forEach(cardId => {
            const answers = answersByCard[cardId]
            
            // Sort by date descending (most recent first)
            answers.sort((a, b) => new Date(b.answeredAt) - new Date(a.answeredAt))
            
            // Check if last N answers were correct and within mastery window
            if (answers.length >= masteryStreakCount) {
               const recentAnswers = answers.slice(0, masteryStreakCount)
               const allCorrect = recentAnswers.every(answer => answer.answeredCorrectly)
               
               if (allCorrect) {
                  // Check if they're within the mastery window
                  const oldestCorrectAnswer = recentAnswers[recentAnswers.length - 1]
                  const newestCorrectAnswer = recentAnswers[0]
                  const timeDiff = new Date(newestCorrectAnswer.answeredAt) - new Date(oldestCorrectAnswer.answeredAt)
                  
                  if (timeDiff <= masteryWindowMs) {
                     newlyMasteredCardIds.push(cardId)
                  }
               }
            }
         })
         
         return newlyMasteredCardIds
      },
      
      /**
       * Helper method to update mastered cards cache in AccountDeck records
       * @private
       */
      async _updateMasteredCardsCache(accountDecks, newlyMasteredCardIds) {
         if (newlyMasteredCardIds.length === 0) return
         
         // Get card details to map them to their decks
         const masteredCards = await dbCtx.card.byIdArray(newlyMasteredCardIds)
         
         // Group mastered cards by deck ID
         const masteredByDeckId = {}
         masteredCards.forEach(card => {
            if (!masteredByDeckId[card.deckId]) {
               masteredByDeckId[card.deckId] = []
            }
            masteredByDeckId[card.deckId].push(card.id)
         })
         
         // Update each AccountDeck with its newly mastered cards
         for (const accountDeck of accountDecks) {
            const deckMasteredCards = masteredByDeckId[accountDeck.deckId] || []
            
            if (deckMasteredCards.length > 0) {
               // Add to existing mastered cards, avoiding duplicates
               const existingMastered = new Set(accountDeck.masteredCardIds || [])
               deckMasteredCards.forEach(cardId => existingMastered.add(cardId))
               accountDeck.masteredCardIds = Array.from(existingMastered)
               
               // Update in database
               await dbCtx.accountDeck.update(accountDeck)
            }
         }
      },
      
      /**
       * Helper method to build quiz from prioritized cards using steps 5 & 6 logic
       * @private
       */
      _buildQuizFromPrioritizedCards(availableCards, questionAnswers, targetQuestionCount, reviewCycleDays) {
         // Step 5: Separate unasked vs asked cards
         const answeredCardIds = new Set(questionAnswers.map(qa => qa.cardId))
         const unaskedCards = availableCards.filter(card => !answeredCardIds.has(card.id))
         const askedCards = availableCards.filter(card => answeredCardIds.has(card.id))
         
         let selectedCardIds = []
         
         // Step 5.1: If enough unasked questions, use only those
         if (unaskedCards.length >= targetQuestionCount) {
            // Randomly select from unasked cards
            const shuffled = [...unaskedCards].sort(() => 0.5 - Math.random())
            selectedCardIds = shuffled.slice(0, targetQuestionCount).map(card => card.id)
         } else {
            // Step 5.2: Add all unasked cards, then fill with worst performers
            selectedCardIds = unaskedCards.map(card => card.id)
            const remainingNeeded = targetQuestionCount - selectedCardIds.length
            
            if (remainingNeeded > 0 && askedCards.length > 0) {
               // Step 6: Sort asked cards by success rate (worst to best), then by age (oldest to newest)
               const cardPerformance = this._calculateCardPerformance(askedCards, questionAnswers, reviewCycleDays)
               const sortedWorstPerformers = cardPerformance
                  .sort((a, b) => {
                     // First by success rate (ascending - worst first)
                     if (a.successRate !== b.successRate) {
                        return a.successRate - b.successRate
                     }
                     // Then by age (ascending - oldest first)
                     return a.oldestAnswerDate - b.oldestAnswerDate
                  })
                  .slice(0, remainingNeeded)
                  .map(perf => perf.cardId)
               
               selectedCardIds = selectedCardIds.concat(sortedWorstPerformers)
            }
         }
         
         return selectedCardIds
      },
      
      /**
       * Helper method to calculate performance metrics for cards
       * @private
       */
      _calculateCardPerformance(cards, questionAnswers, reviewCycleDays) {
         const reviewCutoffDate = new Date()
         reviewCutoffDate.setDate(reviewCutoffDate.getDate() - reviewCycleDays)
         
         return cards.map(card => {
            const cardAnswers = questionAnswers.filter(qa => qa.cardId === card.id)
            const correctAnswers = cardAnswers.filter(qa => qa.answeredCorrectly).length
            const successRate = cardAnswers.length > 0 ? correctAnswers / cardAnswers.length : 0
            
            // Find oldest answer date within review cycle
            const sortedAnswers = cardAnswers.sort((a, b) => new Date(a.answeredAt) - new Date(b.answeredAt))
            const oldestAnswerDate = sortedAnswers.length > 0 ? new Date(sortedAnswers[0].answeredAt) : new Date()
            
            return {
               cardId: card.id,
               successRate,
               oldestAnswerDate,
               totalAnswers: cardAnswers.length,
               correctAnswers
            }
         })
      },

      /**
       * Update mastered cards after quiz completion
       * Detects newly mastered cards and updates AccountDeck.masteredCardIds
       * @param {string} accountId 
       * @param {Quiz} quiz - The completed quiz object
       */
      async updateMasteredCardsAfterCompletion(accountId, quiz) {
         try {
            // Get account settings for mastery criteria
            const account = await dbCtx.account.byId(accountId)
            if (!account) throw new Error('Account not found')
            
            const settings = account.settings
            const masteryStreakCount = settings.masteryStreakCount
            const masteryWindowDays = settings.masteryWindowDays
            
            // Get quiz details to know which decks were involved
            if (!quiz) return
            
            // Get ALL account decks (not just selected ones) for decks involved in the quiz
            const allAccountDecks = await dbCtx.accountDeck.all(accountId)
            const quizDeckIds = quiz.allDeckIds
            const relevantDecks = allAccountDecks.filter(deck => quizDeckIds.includes(deck.deckId))
            
            // For each deck involved in the quiz, check for newly mastered cards
            for (const deck of relevantDecks) {
               const cards = await dbCtx.card.byDeckId(deck.deckId)
               const cardIds = cards.map(card => card.id)
               
               // Calculate cutoff date for mastery window
               const cutoffDate = new Date()
               cutoffDate.setDate(cutoffDate.getDate() - masteryWindowDays)
               
               // Get recent question answers for mastery detection
               const recentAnswers = await this._getRecentQuestionAnswers(accountId, cardIds, cutoffDate)
               
               // Detect newly mastered cards
               const newlyMasteredCardIds = this._detectNewlyMasteredCards(
                  recentAnswers, 
                  masteryStreakCount, 
                  masteryWindowDays
               )
               
               // Add newly mastered cards to the deck's mastered list (avoid duplicates)
               // Ensure masteredCardIds is always an array
               const currentMasteredIds = deck.masteredCardIds || []
               let updatedMasteredIds = [...currentMasteredIds]
               for (const cardId of newlyMasteredCardIds) {
                  if (!updatedMasteredIds.includes(cardId)) {
                     updatedMasteredIds.push(cardId)
                  }
               }
               
               // Update the deck if there are new mastered cards
               if (updatedMasteredIds.length > currentMasteredIds.length) {
                  const updatedDeck = { ...deck, masteredCardIds: updatedMasteredIds }
                  await dbCtx.accountDeck.update(updatedDeck)
                  
                  // Update the state manager's cache to reflect the changes
                  if (typeof stateMgr !== 'undefined' && stateMgr.decks) {
                     const cacheIndex = stateMgr.decks.findIndex(d => d.deckId === deck.deckId)
                     if (cacheIndex !== -1) {
                        stateMgr.decks[cacheIndex].masteredCardIds = updatedMasteredIds
                     }
                  }
               }
            }
         } catch (error) {
            console.error('Error updating mastered cards after completion:', error)
            // Don't throw error - this is not critical for quiz functionality
         }
      },

      /**
       * Delete all quizzes for a specific account
       * @param {string} accountId 
       */
      async deleteAllForAccount(accountId) {
         try {
            const store = getObjectStore(stores.QUIZ, "readwrite");
            const index = store.index("accountId");
            const request = index.getAll(accountId);

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const quizzes = event.target.result;
                  let deleteCount = 0;
                  let totalCount = quizzes.length;

                  if (totalCount === 0) {
                     resolve();
                     return;
                  }

                  quizzes.forEach(quiz => {
                     const deleteRequest = store.delete(quiz.id);
                     deleteRequest.onsuccess = function() {
                        deleteCount++;
                        if (deleteCount === totalCount) {
                           resolve();
                        }
                     };
                     deleteRequest.onerror = function() {
                        reject("Failed to delete quiz: " + quiz.id);
                     };
                  });
               };

               request.onerror = function(event) {
                  reject("Failed to retrieve quizzes for account");
               };
            });
         } catch (error) {
            console.error('Error deleting all quizzes for account:', error);
            throw error;
         }
      },

      /**
       * Get all quizzes for a specific account (alias for byAccountId)
       * @param {string} accountId 
       */
      async allForAccount(accountId) {
         return await this.byAccountId(accountId);
      }
   },
   subject: {
      async all() {
         const store = getObjectStore(stores.SUBJECT, "readonly");
         const request = store.getAll();
         return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result.map(subject => new Subject(subject)));
            request.onerror = () => reject(request.error);
         });
      },
      async get(id) {
         const store = getObjectStore(stores.SUBJECT, "readonly");
         const request = store.get(id);
         return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result ? new Subject(request.result) : undefined);
            request.onerror = () => reject(request.error);
         });
      },
      async byName(name) {
         const nameKey = normalizeSubjectName(name).toLowerCase();
         const store = getObjectStore(stores.SUBJECT, "readonly");
         const request = store.index("nameKey").get(nameKey);
         return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result ? new Subject(request.result) : undefined);
            request.onerror = () => reject(request.error);
         });
      },
      async add(subject) {
         const record = subjectRecord(subject);
         const transaction = db.transaction(stores.SUBJECT, "readwrite");
         transaction.objectStore(stores.SUBJECT).add(record);
         return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve(new Subject(record));
            transaction.onabort = () => reject(transaction.error || new Error("Subject was not added."));
         });
      },
      async rename(id, name) {
         const normalizedName = normalizeSubjectName(name);
         const transaction = db.transaction(stores.SUBJECT, "readwrite");
         const store = transaction.objectStore(stores.SUBJECT);
         let updatedSubject;
         let operationError;
         const request = store.get(id);
         request.onsuccess = () => {
            if (!request.result) {
               operationError = new Error("Subject was not found.");
               transaction.abort();
               return;
            }
            updatedSubject = {
               ...request.result,
               name: normalizedName,
               nameKey: normalizedName.toLowerCase()
            };
            store.put(updatedSubject);
         };
         return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve(new Subject(updatedSubject));
            transaction.onabort = () => {
               const error = operationError || transaction.error;
               reject(error?.name === "ConstraintError"
                  ? new Error("A subject with that name already exists.")
                  : error || new Error("Subject was not renamed."));
            };
         });
      },
      async delete(id) {
         const transaction = db.transaction([stores.SUBJECT, stores.DECK], "readwrite");
         transaction.objectStore(stores.SUBJECT).delete(id);
         const deckCursor = transaction.objectStore(stores.DECK).openCursor();
         deckCursor.onsuccess = () => {
            const cursor = deckCursor.result;
            if (!cursor) return;
            if (cursor.value.subjectId === id) {
               cursor.update({ ...cursor.value, subjectId: null });
            }
            cursor.continue();
         };
         return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transaction.error || new Error("Subject was not deleted."));
         });
      }
   },
   deck: {
      /**
       * First gets all the AccountDeck associated with the account id. Then gets all the decks
       * based on the deck ids from the AccountDecks.  
       * @param {*} acctId 
       * @returns 
       */
      async all(acctId) {
         try {
            const accountDecks = await dbCtx.accountDeck.all(acctId);
            const deckIds = accountDecks.map(ad => ad.deckId);
            const store = getObjectStore(stores.DECK, "readonly");
            const request = store.getAll();

            return await new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  const decks = event.target.result;
                  resolve(decks.filter(deck => deckIds.includes(deck.id)));
               };

               request.onerror = function(event) {
                  reject("Decks not found");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },

      async getAll() {
         try {
            const store = getObjectStore(stores.DECK, "readonly");
            const request = store.getAll();

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(event.target.result);
               };

               request.onerror = function(event) {
                  reject("Error getting all decks");
               };
            });
         } catch (error) {
            console.error(error);
            return [];
         }
      },

      async get(id) {
         try {
            const store = getObjectStore(stores.DECK, "readonly");
            const request = store.get(id);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(event.target.result);
               };

               request.onerror = function(event) {
                  reject("Deck not found");
               };
            });
         } catch (error) {
            console.error(error);
            return null;
         }
      },
      async add(deck) {
         try {
            const store = getObjectStore(stores.DECK, "readwrite");
            const request = store.add(deck);

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve();
               };

               request.onerror = function(event) {
                  reject("Deck not added");
               };
            });
         } catch (error) {
            console.error(error);
         }
      },
      async update(deck) {
         try {
            const store = getObjectStore(stores.DECK, "readwrite");
            const request = store.put(new Deck(deck));

            return new Promise((resolve, reject) => {
               request.onsuccess = function(event) {
                  resolve(true);
               };

               request.onerror = function(event) {
                  resolve(false);
               };
            });
         } catch (error) {
            console.error(error);
            resolve(false);
         }
      }
   },

   //#region Export

   /**
    * Builds the two export file shapes. Pure data: no DOM, no downloads, so the
    * page and the tests share one implementation. See docs/IMPORT_EXPORT_FORMAT.md.
    */
   exporter: {
      KIND_FULL_BACKUP: "full-backup",
      KIND_DECKS: "decks",

      /** Every row of one store, as stored. */
      async dumpStore(storeName) {
         const store = getObjectStore(storeName, "readonly");
         const req = store.getAll();
         return new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
         });
      },

      /**
       * Everything for every student, unmodified, for restoring on another device.
       */
      async fullBackup() {
         const [accounts, accountDecks, decks, cards, quizzes, questionAnswers, metadata] = await Promise.all([
            this.dumpStore(stores.ACCOUNT),
            this.dumpStore(stores.ACCOUNT_DECK),
            this.dumpStore(stores.DECK),
            this.dumpStore(stores.CARD),
            this.dumpStore(stores.QUIZ),
            this.dumpStore(stores.QUESTION_ANSWER),
            dbCtx.metadata.get()
         ]);
         return {
            kind: this.KIND_FULL_BACKUP,
            schemaVersion: DB_VERSION,
            exportDate: new Date().toISOString(),
            accounts,
            accountDecks,
            decks,
            cards,
            quizzes,
            questionAnswers,
            metadata: { selectedAccountId: metadata?.selectedAccountId ?? "" }
         };
      },

      /**
       * The chosen decks with their live cards only. No student data.
       * `subjects` and `subjectId` are reserved for deck grouping and are
       * written empty until that feature lands.
       * @param {string[]} deckIds
       */
      async decks(deckIds) {
         const decks = [];
         for (const deckId of deckIds) {
            const deck = await dbCtx.deck.get(deckId);
            if (!deck) continue;
            const cards = await dbCtx.card.byDeckId(deckId);
            decks.push({
               deckId: deck.id,
               title: deck.title,
               subjectId: null,
               cards: cards.map(card => ({
                  id: card.id,
                  shortPhrase: card.shortPhrase,
                  phrase: card.phrase,
                  answer: card.answer
               }))
            });
         }
         return {
            kind: this.KIND_DECKS,
            schemaVersion: DB_VERSION,
            exportDate: new Date().toISOString(),
            subjects: [],
            decks
         };
      },

      /** Row counts per store, for the "Everything" preview. */
      async counts() {
         const names = [stores.ACCOUNT, stores.DECK, stores.CARD, stores.QUIZ, stores.QUESTION_ANSWER];
         const results = await Promise.all(names.map(n => this.dumpStore(n)));
         return {
            accounts: results[0].length,
            decks: results[1].length,
            cards: results[2].filter(c => !c.deletedDate).length,
            quizzes: results[3].length,
            questionAnswers: results[4].length
         };
      }
   },

   //#endregion

   //#region Import

   /**
    * Reads the two export file shapes back in. Pure data and dbCtx only: the page
    * supplies confirmations through callbacks so this can be exercised in tests.
    * Pipeline: detectKind → checkVersion → migrate → validate → restore/importDecks.
    * See docs/IMPORT_EXPORT_FORMAT.md.
    */
   importer: {
      KIND_FULL_BACKUP: "full-backup",
      KIND_DECKS: "decks",
      /** Oldest schemaVersion the migration ladder can lift to DB_VERSION. */
      OLDEST_SUPPORTED_VERSION: 4,

      /**
       * @returns {"full-backup"|"decks"|null} Explicit `kind` wins; otherwise infer
       * from shape. null means unrecognized.
       */
      detectKind(data) {
         if (!data || typeof data !== "object" || Array.isArray(data)) return null;
         if (data.kind === this.KIND_FULL_BACKUP || data.kind === this.KIND_DECKS) return data.kind;
         if (typeof data.kind === "string") return null;
         if (Array.isArray(data.accounts)) return this.KIND_FULL_BACKUP;
         if (Array.isArray(data.decks) && data.decks.length > 0 && data.decks.every(d => d && Array.isArray(d.cards))) return this.KIND_DECKS;
         return null;
      },

      /**
       * @returns {{ ok: boolean, version: number, error?: string }}
       * Missing version is treated as the oldest supported.
       */
      checkVersion(data) {
         const raw = data?.schemaVersion;
         const version = raw === undefined || raw === null ? this.OLDEST_SUPPORTED_VERSION : raw;
         if (!Number.isInteger(version)) {
            return { ok: false, version, error: `schemaVersion must be an integer, got ${JSON.stringify(raw)}.` };
         }
         if (version > DB_VERSION) {
            return { ok: false, version, error: "This file was exported from a newer version of the app. Update the app and try again." };
         }
         if (version < this.OLDEST_SUPPORTED_VERSION) {
            return { ok: false, version, error: `This file uses schema version ${version}, which is too old to import.` };
         }
         return { ok: true, version };
      },

      /**
       * Lifts a file from its schemaVersion to DB_VERSION one rung at a time.
       * Add a `case N:` when DB_VERSION becomes N+1 and the file shape changed.
       * Returns a new object; the input is not mutated.
       */
      migrate(data, fromVersion) {
         let current = structuredClone(data);
         for (let v = fromVersion; v < DB_VERSION; v++) {
            switch (v) {
               // case 4: current = migrate4to5(current); break;
               default: break;
            }
         }
         current.schemaVersion = DB_VERSION;
         return current;
      },

      /**
       * Validates the whole file before anything is written.
       * @returns {{ ok: boolean, kind: string|null, errors: string[] }}
       * `errors[0]` is the message to show the user.
       */
      validate(data) {
         const errors = [];
         const kind = this.detectKind(data);
         if (!kind) {
            return { ok: false, kind, errors: ["File does not contain recognizable flashcard data."] };
         }
         const str = (v) => typeof v === "string" && v.length > 0;
         const requireArray = (key) => {
            if (!Array.isArray(data[key])) errors.push(`"${key}" must be an array.`);
         };

         if (kind === this.KIND_DECKS) {
            requireArray("decks");
            if (Array.isArray(data.decks)) {
               const seenDecks = new Set();
               const seenCards = new Set();
               data.decks.forEach((deck, i) => {
                  const at = `decks[${i}]`;
                  if (!deck || typeof deck !== "object") { errors.push(`${at} is not an object.`); return; }
                  if (!str(deck.deckId)) errors.push(`${at}.deckId is missing.`);
                  else if (seenDecks.has(deck.deckId)) errors.push(`${at}.deckId "${deck.deckId}" is duplicated.`);
                  else seenDecks.add(deck.deckId);
                  if (!str(deck.title)) errors.push(`${at}.title is missing.`);
                  if (!Array.isArray(deck.cards)) { errors.push(`${at}.cards must be an array.`); return; }
                  deck.cards.forEach((card, j) => {
                     const cat = `${at}.cards[${j}]`;
                     if (!card || typeof card !== "object") { errors.push(`${cat} is not an object.`); return; }
                     if (!str(card.id)) errors.push(`${cat}.id is missing.`);
                     else if (seenCards.has(card.id)) errors.push(`${cat}.id "${card.id}" is duplicated.`);
                     else seenCards.add(card.id);
                     for (const f of ["shortPhrase", "phrase", "answer"]) {
                        if (typeof card[f] !== "string") errors.push(`${cat}.${f} must be a string.`);
                     }
                  });
               });
            }
         } else {
            const required = {
               accounts: ["id", "name"],
               accountDecks: ["accountId", "deckId"],
               decks: ["id", "title"],
               cards: ["id", "deckId"],
               quizzes: ["id", "accountId"],
               questionAnswers: ["id", "accountId", "cardId"]
            };
            for (const [key, fields] of Object.entries(required)) {
               requireArray(key);
               if (!Array.isArray(data[key])) continue;
               data[key].forEach((row, i) => {
                  const at = `${key}[${i}]`;
                  if (!row || typeof row !== "object") { errors.push(`${at} is not an object.`); return; }
                  for (const f of fields) if (!str(row[f])) errors.push(`${at}.${f} is missing.`);
               });
            }
            if (data.metadata !== undefined && (data.metadata === null || typeof data.metadata !== "object")) {
               errors.push(`"metadata" must be an object.`);
            }
         }
         return { ok: errors.length === 0, kind, errors };
      },

      /**
       * Replaces every store with the file's rows in one transaction, so a failure
       * part-way aborts the whole restore and leaves the database untouched.
       * Rows are written as-is (no pruning), which is why this does not go through
       * quiz.add / questionAnswer.add.
       * @returns {Promise<{ accounts: number, decks: number, cards: number, quizzes: number, questionAnswers: number, selectedAccountId: string }>}
       */
      async restoreFullBackup(data) {
         const names = [stores.ACCOUNT, stores.ACCOUNT_DECK, stores.DECK, stores.CARD, stores.QUIZ, stores.QUESTION_ANSWER, stores.METADATA];
         const tx = db.transaction(names, "readwrite");
         // tx.error is null when a request (not the transaction itself) fails, so
         // remember the first request error to report something useful on abort.
         let firstError = null;
         const track = (req) => { req.onerror = () => { firstError ??= req.error; }; return req; };
         const put = (storeName, rows) => rows.forEach(row => track(tx.objectStore(storeName).put(row)));

         names.forEach(n => tx.objectStore(n).clear());
         put(stores.ACCOUNT, data.accounts.map(a => new Account(a)));
         put(stores.ACCOUNT_DECK, data.accountDecks.map(ad => new AccountDeck(ad)));
         put(stores.DECK, data.decks.map(d => new Deck(d)));
         put(stores.CARD, data.cards.map(c => new Card(c)));
         put(stores.QUIZ, data.quizzes.map(q => new Quiz(q)));
         put(stores.QUESTION_ANSWER, data.questionAnswers.map(a => new QuestionAnswer(a)));

         const wanted = data.metadata?.selectedAccountId ?? "";
         const selectedAccountId = data.accounts.some(a => a.id === wanted) ? wanted : "";
         track(tx.objectStore(stores.METADATA).put(new MetaData({ id: 1, selectedAccountId })));

         await new Promise((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? firstError);
            tx.onabort = () => reject(tx.error ?? firstError ?? new Error("Restore aborted"));
         });

         return {
            accounts: data.accounts.length,
            decks: data.decks.length,
            cards: data.cards.length,
            quizzes: data.quizzes.length,
            questionAnswers: data.questionAnswers.length,
            selectedAccountId
         };
      },

      /**
       * Adds a decks file to one student. For a deckId that student already has,
       * `decide({ deckId, title, existingTitle })` is awaited and must return
       * "overwrite" or "skip". Each deck is written in its own transaction.
       * `subjects` / `subjectId` are ignored until deck grouping lands.
       * @param {object} data Validated decks file
       * @param {string} accountId Target student
       * @param {(conflict: {deckId: string, title: string, existingTitle: string}) => Promise<"overwrite"|"skip">} decide
       * @returns {Promise<{ added: number, overwritten: number, skipped: number, cards: number }>}
       */
      async importDecks(data, accountId, decide) {
         if (!str(accountId)) throw new Error("A student must be selected to import decks.");
         const existingLinks = await dbCtx.accountDeck.all(accountId);
         const linked = new Set(existingLinks.map(l => l.deckId));
         const summary = { added: 0, overwritten: 0, skipped: 0, cards: 0 };

         for (const deck of data.decks) {
            let mode = "add";
            if (linked.has(deck.deckId)) {
               const existing = await dbCtx.deck.get(deck.deckId);
               const choice = await decide({ deckId: deck.deckId, title: deck.title, existingTitle: existing?.title ?? "" });
               if (choice !== "overwrite") { summary.skipped++; continue; }
               mode = "overwrite";
            }

            const tx = db.transaction([stores.DECK, stores.CARD, stores.ACCOUNT_DECK], "readwrite");
            const deckStore = tx.objectStore(stores.DECK);
            const cardStore = tx.objectStore(stores.CARD);
            const linkStore = tx.objectStore(stores.ACCOUNT_DECK);
            let firstError = null;
            const track = (req) => { req.onerror = () => { firstError ??= req.error; }; return req; };

            if (mode === "overwrite") {
               // Replace the card set: anything not in the file goes away.
               const current = await new Promise((resolve, reject) => {
                  const req = cardStore.index("deckId").getAllKeys(deck.deckId);
                  req.onsuccess = () => resolve(req.result);
                  req.onerror = () => reject(req.error);
               });
               const keep = new Set(deck.cards.map(c => c.id));
               current.filter(id => !keep.has(id)).forEach(id => track(cardStore.delete(id)));
            }

            track(deckStore.put(new Deck({ id: deck.deckId, title: deck.title })));
            deck.cards.forEach(c => track(cardStore.put(new Card({
               id: c.id, deckId: deck.deckId, shortPhrase: c.shortPhrase, phrase: c.phrase, answer: c.answer
            }))));
            if (mode === "add") {
               track(linkStore.put(new AccountDeck({ accountId, deckId: deck.deckId })));
            }

            await new Promise((resolve, reject) => {
               tx.oncomplete = () => resolve();
               tx.onerror = () => reject(tx.error ?? firstError);
               tx.onabort = () => reject(tx.error ?? firstError ?? new Error("Deck import aborted"));
            });

            summary[mode === "add" ? "added" : "overwritten"]++;
            summary.cards += deck.cards.length;
         }
         return summary;

         function str(v) { return typeof v === "string" && v.length > 0; }
      }
   }

   //#endregion
}

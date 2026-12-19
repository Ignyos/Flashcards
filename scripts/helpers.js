newId = (len = 6) => {
   const c='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
   let o='';
   for (let i = 0; i < len; i++ )
      {
         const r = Math.floor(Math.random() * c.length);
         o += c[r];
      }
   return o;
}

getRandomNElements = (arr, n) => {
   let result = new Array(n),
       len = arr.length,
       taken = new Array(len);
   if (n > len) n = len;
   while (n--) {
      const x = Math.floor(Math.random() * len);
      result[n] = arr[x in taken ? taken[x] : x];
      taken[x] = --len in taken ? taken[len] : len;
   }
   return result;
}

async function newCardId() {
   let i = 0
   let id = newId(6)
   while (await dbCtx.card.exists(id) && i < 10) {
      id = newId(6)
      i++
   }
   if (i >= 10) {
      messageCenter.addError("Unable to create a new card id")
   }
   return id
}

getNavItemPill = (text, enabled) => {
   let ele = document.createElement('div')
   ele.innerText = text
   if (enabled) {
      ele.classList.add('pill')
   } else {
      ele.classList.add('pill-disabled')
   }
   return ele
}

//#region On-demand libraries

/**
 * Appends a <script> or <link rel="stylesheet"> to <head> once and resolves when it
 * has loaded. Repeat calls for the same URL return the same promise.
 */
const loadedAssets = {}
loadAsset = (url) => {
   if (!loadedAssets[url]) {
      loadedAssets[url] = new Promise((resolve, reject) => {
         const isCss = url.endsWith('.css')
         const ele = document.createElement(isCss ? 'link' : 'script')
         if (isCss) {
            ele.rel = 'stylesheet'
            ele.href = url
         } else {
            ele.src = url
         }
         ele.addEventListener('load', () => resolve())
         ele.addEventListener('error', () => {
            delete loadedAssets[url]
            reject(new Error(`Failed to load ${url}`))
         })
         document.head.appendChild(ele)
      })
   }
   return loadedAssets[url]
}

/**
 * Loads the vendored Quill rich-text editor (lib/quill) the first time a card
 * editor is opened, so pages that never edit cards do not pay for it.
 */
loadQuill = async () => {
   if (window.Quill) return
   await Promise.all([
      loadAsset('./lib/quill/quill.snow.css'),
      loadAsset('./lib/quill/quill.min.js')
   ])
}

//#endregion
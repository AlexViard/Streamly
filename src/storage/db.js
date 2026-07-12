// Wrapper minimal IndexedDB → Promises. Deux stores :
// - collections : blobs de données (chaînes, VOD, EPG...) — 1 enregistrement
//   par collection et par compte, jamais 1 par item (10 000 puts individuels
//   sont rédhibitoires sur le hardware TV)
// - kv : divers (positions de reprise, préférences...)
const DB_NAME = 'streamly'
const DB_VERSION = 1

export const STORE_COLLECTIONS = 'collections'
export const STORE_KV = 'kv'

let dbPromise = null

export function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_COLLECTIONS)) {
        db.createObjectStore(STORE_COLLECTIONS)
      }
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
  return dbPromise
}

async function withStore(storeName, mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const result = fn(tx.objectStore(storeName))
    tx.oncomplete = () => resolve(result.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export function idbGet(storeName, key) {
  return withStore(storeName, 'readonly', (store) => store.get(key))
}

export function idbPut(storeName, key, value) {
  return withStore(storeName, 'readwrite', (store) => store.put(value, key))
}

export function idbDelete(storeName, key) {
  return withStore(storeName, 'readwrite', (store) => store.delete(key))
}

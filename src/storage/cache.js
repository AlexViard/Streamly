// Cache stale-while-revalidate au-dessus d'IndexedDB.
//
// loadCollection() :
//   1. lit le cache → si présent, onData(cached) immédiatement (affichage instantané)
//   2. fetch en arrière-plan
//   3. compare le hash du résultat frais à celui du cache
//   4. écrit + onData(fresh) SEULEMENT si le contenu a changé (pas de re-render inutile)
//
// Le fetch échoue ? Si on avait un cache, on reste dessus (status 'offline').
// Sans cache, l'erreur remonte à l'appelant.
import { idbGet, idbPut, idbDelete, STORE_COLLECTIONS } from './db.js'
import { hashStr } from '../utils/hash.js'

export async function readCollection(key) {
  try {
    return (await idbGet(STORE_COLLECTIONS, key)) ?? null
  } catch {
    // IDB corrompu/indisponible : on se comporte comme un cache vide
    return null
  }
}

export async function writeCollection(key, data, hash) {
  const entry = {
    data,
    hash: hash ?? hashStr(JSON.stringify(data)),
    updatedAt: Date.now(),
  }
  await idbPut(STORE_COLLECTIONS, key, entry)
  return entry
}

export function dropCollection(key) {
  return idbDelete(STORE_COLLECTIONS, key)
}

// status transmis à onStatus : 'loading' (rien en cache, fetch en cours),
// 'revalidating' (cache affiché, fetch en cours), 'fresh' (à jour),
// 'offline' (fetch échoué, cache conservé)
export async function loadCollection({ key, fetcher, onData, onStatus, minAgeMs = 0 }) {
  const cached = await readCollection(key)

  if (cached) {
    onData(cached.data, { fromCache: true, updatedAt: cached.updatedAt })
    if (minAgeMs > 0 && Date.now() - cached.updatedAt < minAgeMs) {
      onStatus?.('fresh')
      return
    }
    onStatus?.('revalidating')
  } else {
    onStatus?.('loading')
  }

  let fresh
  try {
    fresh = await fetcher()
  } catch (err) {
    if (!cached) throw err
    onStatus?.('offline', err)
    return
  }

  const hash = hashStr(JSON.stringify(fresh))
  if (!cached || cached.hash !== hash) {
    await writeCollection(key, fresh, hash)
    onData(fresh, { fromCache: false, updatedAt: Date.now() })
  }
  onStatus?.('fresh')
}

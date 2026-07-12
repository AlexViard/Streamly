// Reprise de lecture : position par item (films, épisodes) dans le store kv.
// Clé stable : l'id d'item l'est déjà (stream_id Xtream, hash d'URL en M3U).
import { idbGet, idbPut, idbDelete, STORE_KV } from './db.js'

const posKey = (accountId, itemId) => `pos:${accountId}:${itemId}`

export async function getPosition(accountId, itemId) {
  try {
    return (await idbGet(STORE_KV, posKey(accountId, itemId))) ?? null
  } catch {
    return null
  }
}

export function savePosition(accountId, itemId, time, duration) {
  return idbPut(STORE_KV, posKey(accountId, itemId), {
    time,
    duration,
    updatedAt: Date.now(),
  }).catch(() => {})
}

export function clearPosition(accountId, itemId) {
  return idbDelete(STORE_KV, posKey(accountId, itemId)).catch(() => {})
}

// Une reprise n'a de sens que si on a passé l'intro et pas fini le film
export function isResumable(pos) {
  return Boolean(pos && pos.duration && pos.time > 15 && pos.time / pos.duration < 0.95)
}

export function formatTime(seconds) {
  const s = Math.floor(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

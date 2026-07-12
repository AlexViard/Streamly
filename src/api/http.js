const DEV = import.meta.env.DEV

// Sur TV, l'app packagée n'est pas soumise au CORS : requêtes directes.
// En dev navigateur, on passe par le middleware /__proxy du serveur Vite.
export function proxied(url) {
  return DEV ? `/__proxy?url=${encodeURIComponent(url)}` : url
}

async function fetchWithTimeout(url, timeoutMs) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(proxied(url), { signal: ctrl.signal })
    if (!res.ok) throw new Error(`Erreur serveur (HTTP ${res.status})`)
    return res
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Le serveur ne répond pas (timeout)', { cause: err })
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJson(url, { timeoutMs = 20000 } = {}) {
  const res = await fetchWithTimeout(url, timeoutMs)
  try {
    return await res.json()
  } catch {
    throw new Error('Réponse illisible du serveur (JSON invalide)')
  }
}

// Timeout large : certaines playlists M3U dépassent 10 Mo
export async function fetchText(url, { timeoutMs = 90000 } = {}) {
  const res = await fetchWithTimeout(url, timeoutMs)
  return res.text()
}

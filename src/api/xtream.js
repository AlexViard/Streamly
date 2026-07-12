// Client Xtream Codes (player_api.php).
// Toutes les fonctions prennent un `account` : { server, username, password }.
import { fetchJson } from './http.js'

// Tolère ce que les gens collent depuis leur mail d'abonnement : URL sans
// schéma, avec /player_api.php, /get.php ou /c à la fin, slash final...
export function normalizeServer(input) {
  let s = String(input).trim()
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`
  s = s.replace(/\/+$/, '')
  s = s.replace(/\/(player_api\.php|get\.php|xmltv\.php|c)$/i, '')
  return s
}

function apiUrl(account, action, params) {
  const url = new URL(`${account.server}/player_api.php`)
  url.searchParams.set('username', account.username)
  url.searchParams.set('password', account.password)
  if (action) url.searchParams.set('action', action)
  if (params) {
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  }
  return url.toString()
}

// Certains panels renvoient {} ou une chaîne d'erreur au lieu d'un tableau
const ensureArray = (v) => (Array.isArray(v) ? v : [])

export async function authenticate({ server, username, password }) {
  const account = {
    server: normalizeServer(server),
    username: username.trim(),
    password: password.trim(),
  }
  const data = await fetchJson(apiUrl(account))
  const user = data?.user_info
  if (!user || Number(user.auth) !== 1) {
    throw new Error('Identifiants refusés par le serveur')
  }
  if (user.status && user.status !== 'Active') {
    throw new Error(`Compte non actif (statut : ${user.status})`)
  }
  return { account, userInfo: user, serverInfo: data.server_info ?? {} }
}

export async function getLiveCategories(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_live_categories')))
}

export async function getLiveStreams(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_live_streams')))
}

export async function getVodCategories(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_vod_categories')))
}

export async function getVodStreams(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_vod_streams')))
}

export async function getSeriesCategories(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_series_categories')))
}

export async function getSeries(account) {
  return ensureArray(await fetchJson(apiUrl(account, 'get_series')))
}

// Épisodes + infos d'une série (fiche série)
export function getSeriesInfo(account, seriesId) {
  return fetchJson(apiUrl(account, 'get_series_info', { series_id: seriesId }))
}

// Synopsis, casting, durée... d'un film (fiche VOD)
export function getVodInfo(account, vodId) {
  return fetchJson(apiUrl(account, 'get_vod_info', { vod_id: vodId }))
}

export function liveStreamUrl(account, streamId, ext = 'm3u8') {
  return `${account.server}/live/${account.username}/${account.password}/${streamId}.${ext}`
}

export function vodStreamUrl(account, streamId, ext) {
  return `${account.server}/movie/${account.username}/${account.password}/${streamId}.${ext || 'mp4'}`
}

export function seriesEpisodeUrl(account, episodeId, ext) {
  return `${account.server}/series/${account.username}/${account.password}/${episodeId}.${ext || 'mp4'}`
}

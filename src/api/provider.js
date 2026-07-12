// Normalise les deux sources (Xtream Codes / playlist M3U) vers des sections
// { categories: [{id, name}], items: [{id, name, logo, categoryId, ...}] }.
// Un item avec `url` est lisible directement ; un item avec `seriesId` (sans
// url) passe par la fiche série (Phase 3).
//
// Stratégie de cache :
// - Xtream : 1 collection par section (`live:`, `vod:`, `series:`), chargée
//   à la première visite de l'onglet — pas de triple fetch au boot.
// - M3U : la playlist ne se télécharge qu'une fois ; on met en cache le blob
//   classé complet (`playlist:`) et chaque onglet y pioche sa section.
import {
  getLiveCategories,
  getLiveStreams,
  getVodCategories,
  getVodStreams,
  getSeriesCategories,
  getSeries,
  liveStreamUrl,
  vodStreamUrl,
} from './xtream.js'
import { parseM3U, classifyM3U } from './m3u.js'
import { fetchText } from './http.js'
import { loadCollection } from '../storage/cache.js'

export const SECTIONS = [
  { id: 'live', label: 'TV en direct' },
  { id: 'vod', label: 'Films' },
  { id: 'series', label: 'Séries' },
]

export function m3uCacheKey(account) {
  return `playlist:${account.id}`
}

const mapCategories = (raw) =>
  raw.map((c) => ({ id: String(c.category_id), name: c.category_name ?? '' }))

async function fetchXtreamSection(account, section) {
  if (section === 'live') {
    const [cats, streams] = await Promise.all([
      getLiveCategories(account),
      getLiveStreams(account),
    ])
    return {
      categories: mapCategories(cats),
      items: streams.map((s) => ({
        id: `x:${s.stream_id}`,
        name: s.name ?? '',
        logo: s.stream_icon || '',
        categoryId: String(s.category_id ?? ''),
        epgId: s.epg_channel_id || '',
        url: liveStreamUrl(account, s.stream_id),
        // Certains panels ne servent pas de HLS : le player bascule sur ce
        // flux MPEG-TS brut (mpegts.js) si le .m3u8 échoue
        urlTs: liveStreamUrl(account, s.stream_id, 'ts'),
      })),
    }
  }
  if (section === 'vod') {
    const [cats, streams] = await Promise.all([
      getVodCategories(account),
      getVodStreams(account),
    ])
    return {
      categories: mapCategories(cats),
      items: streams.map((s) => ({
        id: `v:${s.stream_id}`,
        name: s.name ?? '',
        logo: s.stream_icon || '',
        categoryId: String(s.category_id ?? ''),
        vodId: s.stream_id, // pour get_vod_info (fiche film)
        url: vodStreamUrl(account, s.stream_id, s.container_extension),
      })),
    }
  }
  const [cats, series] = await Promise.all([
    getSeriesCategories(account),
    getSeries(account),
  ])
  return {
    categories: mapCategories(cats),
    items: series.map((s) => ({
      id: `s:${s.series_id}`,
      name: s.name ?? '',
      logo: s.cover || '',
      categoryId: String(s.category_id ?? ''),
      seriesId: s.series_id,
    })),
  }
}

async function fetchM3UPlaylist(account) {
  const parsed = parseM3U(await fetchText(account.url))
  if (parsed.channels.length === 0) throw new Error('Playlist vide ou illisible')
  return classifyM3U(parsed)
}

const EMPTY_SECTION = { categories: [], items: [] }

// Même contrat que loadCollection : onData/onStatus, promesse rejetée
// seulement si aucun cache n'existe.
export function loadSection({ account, section, onData, onStatus }) {
  if (account.type === 'xtream') {
    return loadCollection({
      key: `${section}:${account.id}`,
      fetcher: () => fetchXtreamSection(account, section),
      onData,
      onStatus,
    })
  }
  return loadCollection({
    key: m3uCacheKey(account),
    fetcher: () => fetchM3UPlaylist(account),
    onData: (blob, meta) => onData(blob[section] ?? EMPTY_SECTION, meta),
    onStatus,
  })
}

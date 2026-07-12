// Parseur M3U/M3U8 (playlists IPTV avec attributs tvg-*).
// Une seule passe sur les lignes, une seule regex par ligne #EXTINF :
// ~10 000 chaînes parsées en quelques dizaines de ms, même sur TV.
import { hashStr } from '../utils/hash.js'

const ATTR_RE = /([\w-]+)="([^"]*)"/g
const NO_GROUP = 'Sans catégorie'

function parseExtinf(line) {
  ATTR_RE.lastIndex = 0
  const attrs = {}
  let end = 8 // longueur de '#EXTINF:'
  let m
  while ((m = ATTR_RE.exec(line))) {
    attrs[m[1].toLowerCase()] = m[2]
    end = ATTR_RE.lastIndex
  }
  // Le nom affiché est ce qui suit la première virgule après les attributs
  const comma = line.indexOf(',', end)
  const name = comma === -1 ? '' : line.slice(comma + 1).trim()
  return { attrs, name }
}

// Retourne la même forme que le provider Xtream :
// { categories: [{id, name}], channels: [{id, name, logo, categoryId, epgId, url}] }
export function parseM3U(text) {
  const channels = []
  const categoryIds = new Map() // nom de groupe -> id
  const categories = []
  const lines = text.split('\n')
  let pending = null

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (line.charCodeAt(line.length - 1) === 13) line = line.slice(0, -1) // \r
    if (!line) continue

    if (line.charCodeAt(0) === 35 /* '#' */) {
      if (line.startsWith('#EXTINF:')) pending = parseExtinf(line)
      continue
    }
    if (!pending) continue

    const url = line.trim()
    const { attrs, name } = pending
    pending = null

    const group = attrs['group-title'] || NO_GROUP
    let categoryId = categoryIds.get(group)
    if (categoryId === undefined) {
      categoryId = `g${categoryIds.size}`
      categoryIds.set(group, categoryId)
      categories.push({ id: categoryId, name: group })
    }

    channels.push({
      // L'URL est le seul identifiant stable d'une playlist M3U (les noms
      // bougent, l'ordre aussi) : indispensable pour les favoris/reprise
      id: `m3u:${hashStr(url)}`,
      name: name || attrs['tvg-name'] || url,
      logo: attrs['tvg-logo'] || '',
      categoryId,
      epgId: attrs['tvg-id'] || '',
      url,
    })
  }

  return { categories, channels }
}

// Répartit une playlist M3U en trois sections (TV / Films / Séries) : les
// serveurs Xtream génèrent des URLs /movie/ et /series/, et une extension de
// fichier vidéo signale de la VOD même hors convention Xtream.
const VOD_EXT_RE = /\.(mp4|mkv|avi|mov|wmv|flv|webm)(\?.*)?$/i

function sectionOf(url) {
  const lower = url.toLowerCase()
  if (lower.includes('/movie/')) return 'vod'
  if (lower.includes('/series/')) return 'series'
  if (VOD_EXT_RE.test(lower)) return 'vod'
  return 'live'
}

export function classifyM3U({ categories, channels }) {
  const catById = new Map(categories.map((c) => [c.id, c]))
  const sections = {
    live: { categories: [], items: [] },
    vod: { categories: [], items: [] },
    series: { categories: [], items: [] },
  }
  const seen = { live: new Set(), vod: new Set(), series: new Set() }

  for (const ch of channels) {
    const key = sectionOf(ch.url)
    if (!seen[key].has(ch.categoryId)) {
      seen[key].add(ch.categoryId)
      sections[key].categories.push(catById.get(ch.categoryId))
    }
    sections[key].items.push(ch)
  }
  return sections
}

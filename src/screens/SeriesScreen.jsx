// Fiche série (Xtream) : get_series_info → synopsis + épisodes par saison.
// Sélecteur de saison (‹ ›) puis liste d'épisodes virtualisée ; Enter lance
// l'épisode, et le zapping du player enchaîne les épisodes de la saison.
import { useEffect, useMemo, useState } from 'react'
import {
  useDpad,
  moveIndex,
  KEY_UP,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_ENTER,
  KEY_BACK,
  KEY_CH_UP,
  KEY_CH_DOWN,
} from '../navigation/dpad.js'
import { getSeriesInfo, seriesEpisodeUrl } from '../api/xtream.js'
import { loadCollection } from '../storage/cache.js'
import { VirtualList } from '../components/VirtualList.jsx'
import { PlayerScreen } from './PlayerScreen.jsx'

const EP_ROW_HEIGHT = 64
const EP_VISIBLE_ROWS = 8
const PAGE_JUMP = 5

const pad2 = (n) => String(n ?? 0).padStart(2, '0')

// Selon les panels, `episodes` est {"1": [...], "2": [...]} ou un tableau de
// tableaux ; on aplatit puis regroupe par ep.season → [[numSaison, eps], ...]
function groupBySeason(rawEpisodes) {
  if (!rawEpisodes) return []
  const all = Object.values(rawEpisodes).flat()
  const bySeason = new Map()
  for (const ep of all) {
    const season = Number(ep.season ?? 1)
    let list = bySeason.get(season)
    if (!list) bySeason.set(season, (list = []))
    list.push(ep)
  }
  for (const list of bySeason.values()) {
    list.sort((a, b) => Number(a.episode_num ?? 0) - Number(b.episode_num ?? 0))
  }
  return [...bySeason.entries()].sort((a, b) => a[0] - b[0])
}

export function SeriesScreen({ account, item, onClose }) {
  const [detail, setDetail] = useState(null)
  const [failed, setFailed] = useState(false)
  const [zone, setZone] = useState('seasons') // 'seasons' | 'episodes'
  const [seasonIdx, setSeasonIdx] = useState(0)
  const [epIndex, setEpIndex] = useState(0)
  const [player, setPlayer] = useState(null) // { items, index }

  useEffect(() => {
    let alive = true
    loadCollection({
      key: `seriesinfo:${account.id}:${item.seriesId}`,
      fetcher: () => getSeriesInfo(account, item.seriesId),
      onData: (d) => alive && setDetail(d),
    }).catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [account, item.seriesId])

  const info = detail?.info ?? {}
  const seasons = useMemo(() => groupBySeason(detail?.episodes), [detail])
  const [seasonNum, episodes] = seasons[seasonIdx] ?? [null, []]

  const playItems = useMemo(
    () =>
      episodes.map((ep) => ({
        id: `e:${ep.id}`,
        name: `S${pad2(seasonNum)}E${pad2(ep.episode_num)} — ${ep.title || item.name}`,
        url: seriesEpisodeUrl(account, ep.id, ep.container_extension),
        logo: ep.info?.movie_image || item.logo,
      })),
    [episodes, seasonNum, account, item],
  )

  useDpad((key) => {
    if (zone === 'seasons') {
      switch (key) {
        case KEY_BACK:
          onClose()
          return true
        case KEY_LEFT:
        case KEY_RIGHT:
          setSeasonIdx((i) => moveIndex(i, key === KEY_RIGHT ? +1 : -1, seasons.length))
          setEpIndex(0)
          return true
        case KEY_DOWN:
        case KEY_ENTER:
          if (episodes.length > 0) setZone('episodes')
          return true
        default:
          return true
      }
    }
    switch (key) {
      case KEY_UP:
        if (epIndex === 0) setZone('seasons')
        else setEpIndex((i) => i - 1)
        return true
      case KEY_DOWN:
        setEpIndex((i) => moveIndex(i, +1, episodes.length))
        return true
      case KEY_CH_UP:
      case KEY_CH_DOWN:
        setEpIndex((i) => moveIndex(i, key === KEY_CH_UP ? -PAGE_JUMP : +PAGE_JUMP, episodes.length))
        return true
      case KEY_ENTER:
        setPlayer({ items: playItems, index: epIndex })
        return true
      case KEY_LEFT:
      case KEY_BACK:
        setZone('seasons')
        return true
      default:
        return true
    }
  }, !player)

  return (
    <div className="detail series-detail">
      <div className="series-header">
        {info.cover || item.logo ? (
          <img
            className="poster-medium"
            src={info.cover || item.logo}
            alt=""
            decoding="async"
            onError={(e) => (e.target.style.visibility = 'hidden')}
          />
        ) : (
          <div className="poster-medium" />
        )}
        <div className="content">
          <h1>{info.name || item.name}</h1>
          {info.genre && <div className="meta-line">{info.genre}</div>}
          <p className="plot plot-short">
            {info.plot || (detail ? '' : failed ? 'Détails indisponibles (hors ligne ?)' : 'Chargement…')}
          </p>
          <div className={`season-picker${zone === 'seasons' ? ' is-focused' : ''}`}>
            {seasons.length > 0
              ? `‹  Saison ${seasonNum} (${episodes.length} épisodes)  ›`
              : detail
                ? 'Aucun épisode'
                : '…'}
            {seasons.length > 1 && (
              <span className="season-count">{`${seasonIdx + 1} / ${seasons.length} saisons`}</span>
            )}
          </div>
        </div>
      </div>

      <div className={`series-episodes${zone === 'episodes' ? '' : ' zone-inactive'}`}>
        <VirtualList
          items={episodes}
          itemHeight={EP_ROW_HEIGHT}
          visibleCount={EP_VISIBLE_ROWS}
          focusedIndex={epIndex}
          getKey={(ep) => ep.id}
          renderItem={(ep, index, isFocused) => (
            <div className={`row${isFocused ? ' is-focused' : ''}`}>
              <div className="ep-num">{`E${pad2(ep.episode_num)}`}</div>
              <div className="row-label">{ep.title || `Épisode ${ep.episode_num}`}</div>
              <div className="row-count">{ep.info?.duration || ''}</div>
            </div>
          )}
        />
      </div>

      {player && (
        <PlayerScreen
          account={account}
          items={player.items}
          initialIndex={player.index}
          onClose={() => setPlayer(null)}
        />
      )}
    </div>
  )
}

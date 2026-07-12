// Navigation de contenu : onglets TV en direct / Films / Séries, puis
// catégories à gauche et items à droite (liste pour le live, grille de
// posters pour Films/Séries), le tout virtualisé.
// Chaque section a son cache stale-while-revalidate (voir provider.js) chargé
// à la première visite de l'onglet.
// Enter : live/M3U → lecture directe ; film Xtream → fiche film ;
// série Xtream → fiche série (saisons/épisodes).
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
import { VirtualList } from '../components/VirtualList.jsx'
import { VirtualGrid } from '../components/VirtualGrid.jsx'
import { loadSection, SECTIONS } from '../api/provider.js'
import { warmPlayerEngines } from '../player/engines.js'
import { PlayerScreen } from './PlayerScreen.jsx'
import { MovieScreen } from './MovieScreen.jsx'
import { SeriesScreen } from './SeriesScreen.jsx'

const CAT_ROW_HEIGHT = 60
const ITEM_ROW_HEIGHT = 68
const VISIBLE_ROWS = 12
const PAGE_JUMP = 10
const GRID_COLS = 6
const GRID_ROW_HEIGHT = 295
const GRID_VISIBLE_ROWS = 3
const ALL_ID = '*'

const STATUS_LABELS = {
  loading: 'Chargement…',
  revalidating: 'Mise à jour…',
  fresh: 'À jour',
  offline: 'Hors ligne (cache)',
}

const hideBrokenImg = (e) => (e.target.style.visibility = 'hidden')

export function BrowseScreen({ account }) {
  const [sectionIdx, setSectionIdx] = useState(0)
  const [data, setData] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [zone, setZone] = useState('tabs') // 'tabs' | 'cats' | 'items'
  const [catIndex, setCatIndex] = useState(0)
  const [itemIndex, setItemIndex] = useState(0)
  const [overlay, setOverlay] = useState(null) // { kind: 'player'|'movie'|'series', ... }

  const section = SECTIONS[sectionIdx]
  const isGrid = section.id !== 'live'
  const cols = isGrid ? GRID_COLS : 1

  useEffect(() => {
    let alive = true
    loadSection({
      account,
      section: section.id,
      onData: (d) => alive && setData(d),
      onStatus: (s) => alive && setStatus(s),
    }).catch((err) => {
      if (alive) {
        setStatus('error')
        setError(err.message || 'Chargement impossible')
      }
    })
    return () => {
      alive = false
    }
  }, [account, section.id, retry])

  // Télécharge les chunks hls.js/mpegts.js en tâche de fond, une fois l'UI
  // affichée : le premier lancement de flux n'attend pas le réseau
  useEffect(() => {
    const timer = setTimeout(warmPlayerEngines, 3000)
    return () => clearTimeout(timer)
  }, [])

  const categories = useMemo(() => {
    if (!data) return []
    return [{ id: ALL_ID, name: `Tout — ${section.label}` }, ...data.categories]
  }, [data, section.label])

  const itemsByCat = useMemo(() => {
    if (!data) return new Map()
    const map = new Map()
    for (const item of data.items) {
      let list = map.get(item.categoryId)
      if (!list) map.set(item.categoryId, (list = []))
      list.push(item)
    }
    return map
  }, [data])

  const activeCat = categories[catIndex]
  const items = useMemo(() => {
    if (!data || !activeCat) return []
    if (activeCat.id === ALL_ID) return data.items
    return itemsByCat.get(activeCat.id) ?? []
  }, [data, itemsByCat, activeCat])

  const switchSection = (delta) => {
    setSectionIdx((i) => (i + delta + SECTIONS.length) % SECTIONS.length)
    setData(null)
    setStatus('loading')
    setError('')
    setCatIndex(0)
    setItemIndex(0)
  }

  const openItem = (item) => {
    if (!item) return
    if (account.type === 'xtream' && section.id === 'vod') {
      setOverlay({ kind: 'movie', item })
    } else if (account.type === 'xtream' && section.id === 'series') {
      setOverlay({ kind: 'series', item })
    } else if (item.url) {
      setOverlay({ kind: 'player', items, index: itemIndex })
    }
  }

  // Déplacement 2D dans la grille de posters (1D si cols === 1)
  const moveItemFocus = (key) => {
    switch (key) {
      case KEY_UP:
        setItemIndex((i) => (i - cols >= 0 ? i - cols : i))
        return
      case KEY_DOWN:
        setItemIndex((i) => {
          const lastRowStart = Math.floor((items.length - 1) / cols) * cols
          if (i + cols < items.length) return i + cols
          return i < lastRowStart ? items.length - 1 : i
        })
        return
      case KEY_CH_UP:
      case KEY_CH_DOWN: {
        const jump = cols * (isGrid ? 3 : PAGE_JUMP)
        setItemIndex((i) => moveIndex(i, key === KEY_CH_UP ? -jump : +jump, items.length))
        return
      }
      default:
    }
  }

  useDpad((key) => {
    if (zone === 'tabs' || !data) {
      switch (key) {
        case KEY_LEFT:
        case KEY_RIGHT:
          switchSection(key === KEY_RIGHT ? +1 : -1)
          return true
        case KEY_DOWN:
        case KEY_ENTER:
          if (!data) {
            if (status === 'error' && key === KEY_ENTER) setRetry((n) => n + 1)
            return true
          }
          setZone('cats')
          return true
        default:
          return true
      }
    }
    if (zone === 'cats') {
      switch (key) {
        case KEY_UP:
          if (catIndex === 0) setZone('tabs')
          else {
            setCatIndex((i) => i - 1)
            setItemIndex(0)
          }
          return true
        case KEY_DOWN:
          setCatIndex((i) => moveIndex(i, +1, categories.length))
          setItemIndex(0)
          return true
        case KEY_CH_UP:
        case KEY_CH_DOWN:
          setCatIndex((i) => moveIndex(i, key === KEY_CH_UP ? -PAGE_JUMP : +PAGE_JUMP, categories.length))
          setItemIndex(0)
          return true
        case KEY_RIGHT:
        case KEY_ENTER:
          if (items.length > 0) setZone('items')
          return true
        case KEY_BACK:
          setZone('tabs')
          return true
        default:
          return true
      }
    }
    switch (key) {
      case KEY_UP:
      case KEY_DOWN:
      case KEY_CH_UP:
      case KEY_CH_DOWN:
        moveItemFocus(key)
        return true
      case KEY_LEFT:
        if (itemIndex % cols > 0) setItemIndex((i) => i - 1)
        else setZone('cats')
        return true
      case KEY_RIGHT:
        if (itemIndex % cols < cols - 1) {
          setItemIndex((i) => Math.min(items.length - 1, i + 1))
        }
        return true
      case KEY_ENTER:
        openItem(items[itemIndex])
        return true
      case KEY_BACK:
        setZone('cats')
        return true
      default:
        return true
    }
  }, !overlay)

  return (
    <div className="channels">
      <header className="channels-header">
        <div className="brand">
          Stream<span>ly</span>
        </div>
        <div className={`section-tabs${zone === 'tabs' ? ' is-focused' : ''}`}>
          {SECTIONS.map((s, i) => (
            <div key={s.id} className={`pill${i === sectionIdx ? ' is-active' : ''}`}>
              {s.label}
            </div>
          ))}
        </div>
        <div className="account-name">{account.name}</div>
        <div className="status-badge">
          <div className={`status-dot ${status}`} />
          {status === 'error' ? 'Erreur' : (STATUS_LABELS[status] ?? status)}
        </div>
      </header>

      {!data ? (
        <div className="channels-empty">
          <div className="big">
            {status === 'error' ? 'Chargement impossible' : 'Chargement…'}
          </div>
          {status === 'error' && (
            <>
              <div className="hint">{error}</div>
              <div className="hint">OK pour réessayer · ←/→ pour changer de section</div>
            </>
          )}
        </div>
      ) : (
        <div className="channels-body">
          <aside className={`channels-cats${zone === 'cats' ? '' : ' zone-inactive'}`}>
            <VirtualList
              items={categories}
              itemHeight={CAT_ROW_HEIGHT}
              visibleCount={VISIBLE_ROWS}
              focusedIndex={catIndex}
              getKey={(cat) => cat.id}
              renderItem={(cat, index, isFocused) => (
                <div className={`row${isFocused ? ' is-focused' : ''}`}>
                  <div className="row-label">{cat.name}</div>
                  <div className="row-count">
                    {cat.id === ALL_ID ? data.items.length : (itemsByCat.get(cat.id)?.length ?? 0)}
                  </div>
                </div>
              )}
            />
          </aside>

          <section className={`channels-list${zone === 'items' ? '' : ' zone-inactive'}`}>
            {items.length === 0 ? (
              <div className="channels-empty">
                <div className="hint">Aucun contenu dans cette section</div>
              </div>
            ) : isGrid ? (
              <VirtualGrid
                items={items}
                columns={GRID_COLS}
                rowHeight={GRID_ROW_HEIGHT}
                visibleRows={GRID_VISIBLE_ROWS}
                focusedIndex={itemIndex}
                getKey={(item) => item.id}
                renderItem={(item, index, isFocused) => (
                  <div className={`poster${isFocused ? ' is-focused' : ''}`}>
                    <div className="art">
                      {item.logo ? (
                        <img
                          src={item.logo}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={hideBrokenImg}
                        />
                      ) : null}
                    </div>
                    <div className="title">{item.name}</div>
                  </div>
                )}
              />
            ) : (
              <VirtualList
                items={items}
                itemHeight={ITEM_ROW_HEIGHT}
                visibleCount={VISIBLE_ROWS}
                focusedIndex={itemIndex}
                getKey={(item) => item.id}
                renderItem={(item, index, isFocused) => (
                  <div className={`row${isFocused ? ' is-focused' : ''}`}>
                    {item.logo ? (
                      <img
                        className="row-logo"
                        src={item.logo}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={hideBrokenImg}
                      />
                    ) : (
                      <div className="row-logo-placeholder" />
                    )}
                    <div className="row-label">{item.name}</div>
                  </div>
                )}
              />
            )}
          </section>
        </div>
      )}

      <footer className="channels-footer">
        <div className="now-playing" />
        <div>
          {zone === 'items' && items.length > 0
            ? `${itemIndex + 1} / ${items.length}`
            : data
              ? `${categories.length - 1} catégorie${categories.length - 1 > 1 ? 's' : ''}`
              : ''}
        </div>
      </footer>

      {overlay?.kind === 'player' && (
        <PlayerScreen
          account={account}
          items={overlay.items}
          initialIndex={overlay.index}
          onClose={() => setOverlay(null)}
        />
      )}
      {overlay?.kind === 'movie' && (
        <MovieScreen account={account} item={overlay.item} onClose={() => setOverlay(null)} />
      )}
      {overlay?.kind === 'series' && (
        <SeriesScreen account={account} item={overlay.item} onClose={() => setOverlay(null)} />
      )}
    </div>
  )
}

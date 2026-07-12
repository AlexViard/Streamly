// Fiche film (Xtream) : synopsis, casting, durée... via get_vod_info, avec
// cache SWR (revisite instantanée). Si l'API échoue sans cache, la fiche
// s'affiche quand même en mode dégradé (titre + poster de la liste).
// Boutons : Reprendre (si position sauvée) / Lire du début.
import { useEffect, useMemo, useState } from 'react'
import {
  useDpad,
  moveIndex,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_ENTER,
  KEY_BACK,
} from '../navigation/dpad.js'
import { getVodInfo } from '../api/xtream.js'
import { loadCollection } from '../storage/cache.js'
import { getPosition, clearPosition, isResumable, formatTime } from '../storage/positions.js'
import { PlayerScreen } from './PlayerScreen.jsx'

export function MovieScreen({ account, item, onClose }) {
  const [detail, setDetail] = useState(null)
  const [failed, setFailed] = useState(false)
  const [btnIndex, setBtnIndex] = useState(0)
  const [player, setPlayer] = useState(false)
  const [resume, setResume] = useState(null)

  useEffect(() => {
    let alive = true
    loadCollection({
      key: `vodinfo:${account.id}:${item.vodId}`,
      fetcher: () => getVodInfo(account, item.vodId),
      onData: (d) => alive && setDetail(d),
    }).catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [account, item.vodId])

  // Relire la position quand le player se ferme (le label Reprendre bouge)
  useEffect(() => {
    if (player) return
    let alive = true
    getPosition(account.id, item.id).then((pos) => alive && setResume(pos))
    return () => {
      alive = false
    }
  }, [player, account.id, item.id])

  const info = detail?.info ?? {}
  const meta = useMemo(() => {
    const i = detail?.info ?? {}
    const year = String(i.releasedate || i.release_date || '').slice(0, 4)
    const duration =
      i.duration || (i.duration_secs ? formatTime(Number(i.duration_secs)) : '')
    const rating = i.rating ? `★ ${i.rating}` : ''
    return [year, duration, rating, i.genre].filter(Boolean).join('  ·  ')
  }, [detail])

  const canResume = isResumable(resume)
  const buttons = canResume
    ? [`Reprendre à ${formatTime(resume.time)}`, 'Lire du début']
    : ['Lire']

  const activate = async (i) => {
    if (canResume && i === 1) await clearPosition(account.id, item.id)
    setPlayer(true)
  }

  useDpad((key) => {
    switch (key) {
      case KEY_BACK:
        onClose()
        return true
      case KEY_LEFT:
      case KEY_RIGHT:
        setBtnIndex((i) => moveIndex(i, key === KEY_RIGHT ? +1 : -1, buttons.length))
        return true
      case KEY_ENTER:
        activate(btnIndex)
        return true
      default:
        return true
    }
  }, !player)

  return (
    <div className="detail">
      {info.movie_image || item.logo ? (
        <img
          className="poster-large"
          src={info.movie_image || item.logo}
          alt=""
          decoding="async"
          onError={(e) => (e.target.style.visibility = 'hidden')}
        />
      ) : (
        <div className="poster-large" />
      )}

      <div className="content">
        <h1>{info.name || item.name}</h1>
        {meta && <div className="meta-line">{meta}</div>}
        <p className="plot">
          {info.plot || info.description || (detail ? '' : failed ? '' : 'Chargement…')}
        </p>
        <div className="credits">
          {(info.cast || info.actors) && <div>Casting : {info.cast || info.actors}</div>}
          {info.director && <div>Réalisation : {info.director}</div>}
          {failed && !detail && <div>Détails indisponibles (hors ligne ?)</div>}
        </div>
        <div className="buttons">
          {buttons.map((label, i) => (
            <div key={label} className={`btn${i === btnIndex ? ' is-focused' : ''}`}>
              {label}
            </div>
          ))}
        </div>
      </div>

      {player && (
        <PlayerScreen
          account={account}
          items={[item]}
          initialIndex={0}
          onClose={() => setPlayer(false)}
        />
      )}
    </div>
  )
}

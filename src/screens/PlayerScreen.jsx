// Lecture plein écran + zapping.
//
// Zapping rapide sans préchargement (voir engines.js pour le pourquoi) :
// - les appuis P+/P-/haut/bas ne font qu'un setState (l'overlay suit
//   instantanément), le moteur ne (re)charge que ZAP_DEBOUNCE ms après le
//   dernier appui — enchaîner 10 chaînes ne crée pas 10 connexions
// - le moteur précédent est détruit avant d'attacher le suivant
// - échec d'une URL → bascule auto sur la suivante (.m3u8 → .ts pour Xtream)
//
// Reprise de lecture (fichiers VOD/épisodes uniquement) : position lue avant
// l'attache (seek auto), sauvegardée toutes les 5 s et au démontage, effacée
// quand le visionnage dépasse 95 %.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  useDpad,
  KEY_UP,
  KEY_DOWN,
  KEY_LEFT,
  KEY_RIGHT,
  KEY_ENTER,
  KEY_BACK,
  KEY_CH_UP,
  KEY_CH_DOWN,
  KEY_PLAY,
  KEY_PAUSE,
} from '../navigation/dpad.js'
import { attachStream, detectStreamType } from '../player/engines.js'
import {
  getPosition,
  savePosition,
  clearPosition,
  isResumable,
  formatTime,
} from '../storage/positions.js'

const ZAP_DEBOUNCE_MS = 300
const OVERLAY_HIDE_MS = 3500
const SEEK_STEP_S = 30
const POSITION_SAVE_MS = 5000

export function PlayerScreen({ account, items: itemsProp, initialIndex, onClose }) {
  // Snapshot à l'ouverture : un refresh stale-while-revalidate en arrière-plan
  // ne doit pas faire redémarrer la lecture en cours
  const [items] = useState(itemsProp)
  const [index, setIndex] = useState(initialIndex)
  const [status, setStatus] = useState('loading') // 'loading' | 'playing' | 'error'
  const [errorMsg, setErrorMsg] = useState('')
  const [retryTick, setRetryTick] = useState(0)
  const [overlayTick, setOverlayTick] = useState(0) // relance le timer d'auto-masquage
  const [overlayShown, setOverlayShown] = useState(true)
  const [resumedAt, setResumedAt] = useState(0)
  const videoRef = useRef(null)
  const mountedOnceRef = useRef(false)

  const item = items[index]
  const isFile = useMemo(() => item && detectStreamType(item.url) === 'file', [item])

  const showOverlay = () => {
    setOverlayShown(true)
    setOverlayTick((t) => t + 1)
  }

  // (Re)chargement du flux, débouncé après zapping
  useEffect(() => {
    const video = videoRef.current
    if (!video || !item) return undefined
    let cancelled = false
    let destroy = null
    const candidates = [item.url, item.urlTs].filter(Boolean)
    const resumable = detectStreamType(item.url) === 'file'

    const delay = mountedOnceRef.current ? ZAP_DEBOUNCE_MS : 0
    mountedOnceRef.current = true

    const timer = setTimeout(async () => {
      const saved = resumable ? await getPosition(account.id, item.id) : null
      if (cancelled) return
      const startAt = isResumable(saved) ? saved.time : 0
      setResumedAt(startAt)

      let attempt = 0
      const tryNext = () => {
        if (cancelled) return
        attachStream(video, candidates[attempt], {
          startAt,
          onFatalError: (err) => {
            if (cancelled) return
            attempt += 1
            if (attempt < candidates.length) {
              destroy?.()
              destroy = null
              tryNext()
            } else {
              setStatus('error')
              setErrorMsg(err.message)
            }
          },
        }).then((d) => {
          if (cancelled) d()
          else destroy = d
        })
      }
      tryNext()
    }, delay)

    return () => {
      cancelled = true
      clearTimeout(timer)
      destroy?.()
    }
  }, [item, retryTick, account.id])

  // Sauvegarde périodique de la position (fichiers seulement)
  useEffect(() => {
    const video = videoRef.current
    if (!item || detectStreamType(item.url) !== 'file') return undefined
    const save = () => {
      const time = video.currentTime
      const duration = video.duration
      if (!duration || !isFinite(duration)) return
      if (time / duration > 0.95) clearPosition(account.id, item.id)
      else if (time > 15) savePosition(account.id, item.id, time, duration)
    }
    const interval = setInterval(save, POSITION_SAVE_MS)
    return () => {
      clearInterval(interval)
      save()
    }
  }, [item, account.id])

  // Le statut lecture/buffering vient des événements du <video>, quel que
  // soit le moteur
  useEffect(() => {
    const video = videoRef.current
    const onPlaying = () => setStatus('playing')
    const onWaiting = () => setStatus('loading')
    video.addEventListener('playing', onPlaying)
    video.addEventListener('waiting', onWaiting)
    return () => {
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('waiting', onWaiting)
    }
  }, [])

  // Auto-masquage de l'overlay (toujours visible hors lecture)
  useEffect(() => {
    if (!overlayShown) return undefined
    const timer = setTimeout(() => setOverlayShown(false), OVERLAY_HIDE_MS)
    return () => clearTimeout(timer)
  }, [overlayShown, overlayTick])

  const zap = (delta) => {
    setIndex((i) => (i + delta + items.length) % items.length) // le zapping boucle
    setStatus('loading')
    setErrorMsg('')
    showOverlay()
  }

  useDpad((key) => {
    const video = videoRef.current
    switch (key) {
      case KEY_BACK:
        onClose()
        return true
      case KEY_UP:
      case KEY_CH_UP:
        zap(+1)
        return true
      case KEY_DOWN:
      case KEY_CH_DOWN:
        zap(-1)
        return true
      case KEY_ENTER:
        if (status === 'error') {
          setStatus('loading')
          setErrorMsg('')
          setRetryTick((t) => t + 1)
        } else {
          showOverlay()
        }
        return true
      case KEY_LEFT:
      case KEY_RIGHT:
        if (isFile && video) {
          video.currentTime += key === KEY_RIGHT ? SEEK_STEP_S : -SEEK_STEP_S
          showOverlay()
        }
        return true
      case KEY_PLAY:
        video?.play()
        return true
      case KEY_PAUSE:
        video?.pause()
        showOverlay()
        return true
      default:
        return true // modal : rien ne redescend à l'écran de navigation
    }
  })

  const overlayVisible = overlayShown || status !== 'playing'
  const statusLine = status === 'loading' ? 'Chargement…' : isFile ? 'Lecture' : 'En direct'
  const resumeHint = isFile && resumedAt > 0 ? ` · repris à ${formatTime(resumedAt)}` : ''

  return (
    <div className="player">
      <video ref={videoRef} />

      {status === 'error' && (
        <div className="player-error">
          <div className="big">Lecture impossible</div>
          <div className="hint">{errorMsg}</div>
          <div className="hint">OK pour réessayer · BACK pour revenir</div>
        </div>
      )}

      {overlayVisible && status !== 'error' && (
        <div className="player-overlay">
          <div className="num">{index + 1}</div>
          {item.logo ? (
            <img
              src={item.logo}
              alt=""
              decoding="async"
              onError={(e) => (e.target.style.visibility = 'hidden')}
            />
          ) : null}
          <div className="meta">
            <div className="name">{item.name}</div>
            <div className="sub">
              {statusLine}
              {resumeHint}
              {' · P+/P- zapper · BACK retour'}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

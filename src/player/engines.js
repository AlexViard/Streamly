// Moteurs de lecture, choisis d'après l'URL :
// - .m3u8  → hls.js (MSE), ou HLS natif si MSE indisponible
// - .ts    → mpegts.js (flux MPEG-TS brut live)
// - autre  → <video src> natif (VOD mp4/mkv... le pipeline webOS gère les codecs)
//
// hls.js et mpegts.js sont importés dynamiquement : ils restent hors du bundle
// de boot (chunks séparés) et warmPlayerEngines() les précharge en tâche de
// fond une fois l'UI affichée.
//
// Volontairement PAS de préchargement du flux adjacent pour le zapping : les
// abonnements Xtream sont presque toujours limités à max_connections=1, une
// deuxième connexion ferait rejeter le flux en cours. Le zapping rapide vient
// du débounce + destruction immédiate du moteur précédent (PlayerScreen).
import { proxied } from '../api/http.js'

const DEV = import.meta.env.DEV

export function detectStreamType(url) {
  const clean = url.split('?')[0].toLowerCase()
  if (clean.endsWith('.m3u8')) return 'hls'
  if (clean.endsWith('.ts')) return 'ts'
  return 'file'
}

export function warmPlayerEngines() {
  import('hls.js').catch(() => {})
  import('mpegts.js').catch(() => {})
}

// Autoplay : en dev navigateur la lecture avec son peut être bloquée avant
// interaction ; on retente en muet plutôt que d'échouer.
function safePlay(video) {
  const p = video.play()
  if (p && p.catch) {
    p.catch(() => {
      video.muted = true
      video.play().catch(() => {})
    })
  }
}

function attachFile(video, url, { onFatalError, startAt = 0 }) {
  const onError = () => onFatalError(new Error('Lecture impossible (format non supporté ?)'))
  const onMeta = () => {
    video.currentTime = startAt
  }
  video.addEventListener('error', onError)
  if (startAt > 0) video.addEventListener('loadedmetadata', onMeta, { once: true })
  video.src = url
  safePlay(video)
  return () => {
    video.removeEventListener('error', onError)
    video.removeEventListener('loadedmetadata', onMeta)
    video.removeAttribute('src')
    video.load()
  }
}

// Attache un flux au <video> et démarre la lecture.
// Retourne (async) la fonction de destruction du moteur.
// onFatalError est appelé au plus une fois ; l'appelant enchaîne alors sur
// l'URL de secours suivante (ex. .m3u8 → .ts).
// startAt (reprise de lecture) n'a de sens que pour les fichiers VOD.
export async function attachStream(video, url, { onFatalError, startAt = 0 }) {
  const type = detectStreamType(url)

  if (type === 'hls') {
    const { default: Hls } = await import('hls.js')
    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        // Buffers courts : mémoire TV limitée, et un zapping n'a pas besoin
        // de 60 s d'avance
        maxBufferLength: 20,
        maxMaxBufferLength: 40,
        backBufferLength: 10,
        manifestLoadingMaxRetry: 1,
        fragLoadingMaxRetry: 2,
        // En dev navigateur, chaque requête (manifest + segments) passe par
        // le proxy CORS de Vite ; xhr déjà ouvert → hls.js ne le rouvre pas
        xhrSetup: DEV
          ? (xhr, requestUrl) => xhr.open('GET', proxied(requestUrl), true)
          : undefined,
      })
      let failed = false
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal && !failed) {
          failed = true
          onFatalError(new Error(`HLS: ${data.details}`))
        }
      })
      hls.on(Hls.Events.MANIFEST_PARSED, () => safePlay(video))
      hls.loadSource(url)
      hls.attachMedia(video)
      return () => hls.destroy()
    }
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      return attachFile(video, url, { onFatalError })
    }
    onFatalError(new Error('HLS non supporté sur cet appareil'))
    return () => {}
  }

  if (type === 'ts') {
    const { default: mpegts } = await import('mpegts.js')
    if (!mpegts.getFeatureList().mseLivePlayback) {
      onFatalError(new Error('MPEG-TS non supporté sur cet appareil'))
      return () => {}
    }
    // proxied() est un no-op en prod ; en dev le proxy Vite streame la
    // réponse, donc les flux live infinis passent aussi dans le navigateur
    const player = mpegts.createPlayer({ type: 'mse', isLive: true, url: proxied(url) })
    let failed = false
    player.on(mpegts.Events.ERROR, (errType, detail) => {
      if (!failed) {
        failed = true
        onFatalError(new Error(`MPEG-TS: ${errType} ${detail ?? ''}`))
      }
    })
    player.attachMediaElement(video)
    player.load()
    safePlay(video)
    return () => {
      player.destroy()
    }
  }

  return attachFile(video, url, { onFatalError, startAt })
}

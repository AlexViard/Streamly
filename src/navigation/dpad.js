// Navigation D-pad : un seul listener keydown global + une pile de handlers.
//
// Principe : chaque écran (ou modale) enregistre un handler via useDpad().
// Le dernier enregistré a la priorité ; un handler qui retourne true consomme
// la touche, sinon elle descend dans la pile. Le focus est un simple state
// React local à l'écran (index actif) — aucun calcul de focus spatial, aucune
// mesure DOM : 1 touche = 1 setState = re-render de la fenêtre visible.
import { useEffect, useRef } from 'react'

export const KEY_LEFT = 'left'
export const KEY_RIGHT = 'right'
export const KEY_UP = 'up'
export const KEY_DOWN = 'down'
export const KEY_ENTER = 'enter'
export const KEY_BACK = 'back'
export const KEY_PLAY = 'play'
export const KEY_PAUSE = 'pause'
export const KEY_CH_UP = 'chup'
export const KEY_CH_DOWN = 'chdown'

// keyCodes de la télécommande LG (webOS) + équivalents clavier pour le dev
const CODE_TO_KEY = {
  37: KEY_LEFT,
  38: KEY_UP,
  39: KEY_RIGHT,
  40: KEY_DOWN,
  13: KEY_ENTER,
  461: KEY_BACK, // touche BACK télécommande LG
  27: KEY_BACK, // Échap en dev navigateur
  415: KEY_PLAY,
  19: KEY_PAUSE,
  33: KEY_CH_UP, // P+ (PageUp en dev)
  34: KEY_CH_DOWN, // P- (PageDown en dev)
}

const handlerStack = []
let listenerAttached = false

function onKeyDown(event) {
  const key = CODE_TO_KEY[event.keyCode]
  if (!key) return
  for (let i = handlerStack.length - 1; i >= 0; i--) {
    if (handlerStack[i](key, event) === true) {
      event.preventDefault()
      return
    }
  }
}

export function useDpad(handler, active = true) {
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })

  useEffect(() => {
    if (!active) return undefined
    const wrapped = (key, event) => latest.current(key, event)
    handlerStack.push(wrapped)
    if (!listenerAttached) {
      window.addEventListener('keydown', onKeyDown)
      listenerAttached = true
    }
    return () => {
      const idx = handlerStack.indexOf(wrapped)
      if (idx !== -1) handlerStack.splice(idx, 1)
    }
  }, [active])
}

// Déplacement borné dans une liste (pas de wrap : sur TV, buter en fin de
// liste est moins désorientant que revenir au début sans prévenir)
export function moveIndex(index, delta, length) {
  if (length <= 0) return 0
  return Math.max(0, Math.min(length - 1, index + delta))
}

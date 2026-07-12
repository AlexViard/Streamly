import { useEffect, useState } from 'react'
import { LoginScreen } from './screens/LoginScreen.jsx'
import { BrowseScreen } from './screens/BrowseScreen.jsx'
import { getActiveAccount, setActiveAccount } from './storage/credentials.js'

// Scène fixe 1920x1080 : scale(1) sur la TV (resolution 1920x1080 dans
// appinfo.json), mise à l'échelle dans une fenêtre de dev quelconque.
function useStageScale() {
  const compute = () => Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
  const [scale, setScale] = useState(compute)
  useEffect(() => {
    const onResize = () => setScale(compute())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}

export function App() {
  // Reconnexion auto : lecture synchrone de localStorage, aucun écran de
  // transition si un compte actif existe
  const [account, setAccount] = useState(() => getActiveAccount())
  const scale = useStageScale()

  // Pas encore d'écran de gestion des comptes (Phase 5) : helper console
  // pour se déconnecter pendant le dev — window.__streamly.logout()
  useEffect(() => {
    window.__streamly = {
      logout: () => {
        setActiveAccount(null)
        setAccount(null)
      },
    }
  }, [])

  return (
    <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
      {account ? (
        <BrowseScreen key={account.id} account={account} />
      ) : (
        <LoginScreen onDone={setAccount} />
      )}
    </div>
  )
}

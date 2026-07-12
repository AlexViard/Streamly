// Connexion : Xtream Codes (panel + identifiants) ou playlist M3U directe.
// Navigation verticale au D-pad ; les <input> reçoivent le vrai focus DOM pour
// que le clavier virtuel webOS s'ouvre. Gauche/droite dans un champ déplacent
// le curseur (touche non consommée), sur la rangée d'onglets elles changent
// de mode.
import { useEffect, useRef, useState } from 'react'
import { useDpad, moveIndex, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT, KEY_ENTER, KEY_BACK } from '../navigation/dpad.js'
import { authenticate } from '../api/xtream.js'
import { fetchText } from '../api/http.js'
import { parseM3U, classifyM3U } from '../api/m3u.js'
import { saveAccount } from '../storage/credentials.js'
import { writeCollection } from '../storage/cache.js'
import { m3uCacheKey } from '../api/provider.js'

const XTREAM_FIELDS = [
  { key: 'server', label: 'URL du panel', placeholder: 'http://exemple.tv:8080' },
  { key: 'username', label: "Nom d'utilisateur", placeholder: '' },
  { key: 'password', label: 'Mot de passe', placeholder: '', type: 'password' },
]

const M3U_FIELDS = [
  { key: 'url', label: 'URL de la playlist M3U', placeholder: 'http://exemple.tv/playlist.m3u' },
]

const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export function LoginScreen({ onDone }) {
  const [mode, setMode] = useState('xtream')
  const [values, setValues] = useState({ server: '', username: '', password: '', url: '' })
  const [row, setRow] = useState(1) // 0 = onglets, puis champs, puis bouton
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rowRefs = useRef([])

  const fields = mode === 'xtream' ? XTREAM_FIELDS : M3U_FIELDS
  const rowCount = 1 + fields.length + 1
  const submitRow = rowCount - 1

  useEffect(() => {
    rowRefs.current[row]?.focus()
  }, [row, mode])

  const submit = async () => {
    setError('')
    setBusy(true)
    try {
      if (mode === 'xtream') {
        const { account } = await authenticate(values)
        onDone(saveAccount({ type: 'xtream', name: hostOf(account.server), ...account }))
      } else {
        const url = values.url.trim()
        const parsed = parseM3U(await fetchText(url))
        if (parsed.channels.length === 0) throw new Error('Playlist vide ou illisible')
        const account = saveAccount({ type: 'm3u', name: hostOf(url), url })
        // La playlist est déjà téléchargée : on chauffe le cache (blob classé
        // TV/Films/Séries) pour que l'écran suivant s'affiche instantanément
        await writeCollection(m3uCacheKey(account), classifyM3U(parsed))
        onDone(account)
      }
    } catch (err) {
      setError(err.message || 'Connexion impossible')
      setBusy(false)
    }
  }

  useDpad((key, event) => {
    if (busy) return true
    const inInput = event.target instanceof HTMLInputElement

    switch (key) {
      case KEY_UP:
        setRow((r) => moveIndex(r, -1, rowCount))
        return true
      case KEY_DOWN:
        setRow((r) => moveIndex(r, +1, rowCount))
        return true
      case KEY_LEFT:
      case KEY_RIGHT:
        if (row === 0) {
          setMode((m) => (m === 'xtream' ? 'm3u' : 'xtream'))
          setError('')
          return true
        }
        return !inInput // dans un champ : laisser bouger le curseur
      case KEY_ENTER:
        if (row === submitRow) submit()
        else if (row === 0) setMode((m) => (m === 'xtream' ? 'm3u' : 'xtream'))
        else setRow((r) => moveIndex(r, +1, rowCount))
        return true
      case KEY_BACK:
        return true // rien à quitter ici ; HOME pour sortir de l'app
      default:
        return false
    }
  })

  return (
    <div className="login">
      <div className="login-card">
        <h1 className="login-title">
          Stream<span>ly</span>
        </h1>
        <p className="login-subtitle">Connexion à votre service IPTV</p>

        <div
          ref={(el) => (rowRefs.current[0] = el)}
          tabIndex={-1}
          className={`tabs${row === 0 ? ' is-focused' : ''}`}
        >
          <div className={`tab${mode === 'xtream' ? ' is-active' : ''}`}>Xtream Codes</div>
          <div className={`tab${mode === 'm3u' ? ' is-active' : ''}`}>Playlist M3U</div>
        </div>

        {fields.map((field, i) => {
          const fieldRow = i + 1
          return (
            <div key={field.key} className={`field${row === fieldRow ? ' is-focused' : ''}`}>
              <label htmlFor={`login-${field.key}`}>{field.label}</label>
              <input
                id={`login-${field.key}`}
                ref={(el) => (rowRefs.current[fieldRow] = el)}
                type={field.type ?? 'text'}
                placeholder={field.placeholder}
                value={values[field.key]}
                disabled={busy}
                onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
              />
            </div>
          )
        })}

        <button
          ref={(el) => (rowRefs.current[submitRow] = el)}
          type="button"
          className={`login-submit${row === submitRow ? ' is-focused' : ''}`}
          disabled={busy}
        >
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>

        <div className="login-error">{error}</div>
      </div>
    </div>
  )
}

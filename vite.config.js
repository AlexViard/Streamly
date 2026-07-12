import { Readable } from 'node:stream'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Les panels Xtream ne renvoient pas d'en-têtes CORS. Sur TV ce n'est pas un
// problème (l'app packagée n'est pas soumise au CORS), mais en dev navigateur
// si : ce middleware relaie les requêtes via le serveur Vite.
// Côté client, api/http.js préfixe les URLs par /__proxy?url= en mode dev.
//
// La réponse est STREAMÉE (pipe), jamais bufferisée : indispensable pour les
// flux live infinis (.ts) et les fichiers VOD de plusieurs Go. Les en-têtes
// Range sont relayés pour que le seek VOD fonctionne, et l'upstream est
// annulé dès que le navigateur ferme la connexion — crucial avec des
// abonnements limités à max_connections=1.
const devProxy = () => ({
  name: 'streamly-dev-proxy',
  configureServer(server) {
    server.middlewares.use('/__proxy', async (req, res) => {
      const url = new URL(req.url, 'http://localhost').searchParams.get('url')
      if (!url) {
        res.statusCode = 400
        res.end('missing url param')
        return
      }
      const ctrl = new AbortController()
      res.on('close', () => ctrl.abort())
      try {
        const headers = { 'user-agent': 'Streamly/0.1' }
        if (req.headers.range) headers.range = req.headers.range
        const upstream = await fetch(url, {
          headers,
          redirect: 'follow',
          signal: ctrl.signal,
        })
        res.statusCode = upstream.status
        for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
          const value = upstream.headers.get(name)
          if (value) res.setHeader(name, value)
        }
        if (!upstream.body) {
          res.end()
          return
        }
        const body = Readable.fromWeb(upstream.body)
        body.on('error', () => res.destroy())
        body.pipe(res)
      } catch (err) {
        if (ctrl.signal.aborted) return
        if (!res.headersSent) {
          res.statusCode = 502
          res.end(`proxy error: ${err.message}`)
        } else {
          res.end()
        }
      }
    })
  },
})

export default defineConfig({
  // L'app est chargée depuis le filesystem de la TV : chemins relatifs obligatoires.
  base: './',
  plugins: [react(), devProxy()],
  build: {
    // webOS 6 = Chromium 79
    target: 'chrome79',
    // hls.js est un chunk lazy volontairement gros (chargé en arrière-plan
    // par warmPlayerEngines, jamais sur le chemin critique du boot)
    chunkSizeWarningLimit: 600,
  },
})

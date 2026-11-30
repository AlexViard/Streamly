[![CI](https://github.com/AlexViard/Streamly/actions/workflows/ci.yml/badge.svg)](https://github.com/AlexViard/Streamly/actions/workflows/ci.yml)

> Streamly est un lecteur : il ne fournit aucun contenu ni abonnement. Il lit les playlists M3U et les comptes Xtream Codes que vous possédez légalement.

# Streamly

Client IPTV pour LG Smart TV (webOS 6+), pensé pour être nettement plus rapide
qu'IPTV Smarters Player : cache local stale-while-revalidate, listes
virtualisées pilotées au D-pad, zéro framework TV.

## Stack

- React 19 + Vite (JS pur, exports nommés, pas de TypeScript)
- Cible : webOS 6+ (Chromium 79) — `build.target: 'chrome79'`
- Player (Phase 2) : hls.js + fallback mpegts.js
- Cache : IndexedDB, 1 blob par collection (jamais 1 enregistrement par chaîne)
- Navigation : D-pad custom (pile de handlers keydown, index actif en state React)

## Développement

```sh
npm install
npm run dev        # dev navigateur — flèches = D-pad, Échap = BACK, PgUp/PgDn = P+/P-
npm run lint
```

En dev navigateur, les requêtes vers les panels Xtream passent par le proxy
`/__proxy` du serveur Vite (les panels n'envoient pas d'en-têtes CORS). Sur TV,
l'app packagée n'est pas soumise au CORS : requêtes directes. Le proxy
**streame** les réponses (pipe + en-têtes Range relayés) : le live `.ts`
infini, le HLS et le seek dans un fichier VOD fonctionnent donc aussi dans le
navigateur, et l'upstream est annulé dès que le navigateur coupe — important
avec un abonnement `max_connections=1`.

Pas encore d'écran de gestion de comptes : pour se déconnecter pendant le dev,
`window.__streamly.logout()` dans la console.

## Déploiement TV

Prérequis (une fois) : `npm i -g @webos-tools/cli`, mode développeur activé sur
la TV (app "Developer Mode"), puis `ares-setup-device`.

```sh
npm run tv:package   # build + ares-package dist → release/*.ipk
npm run tv:install   # installe l'ipk sur le device configuré
npm run tv:launch    # lance com.streamly.tv
npm run tv:run       # les trois d'un coup
npm run icons        # régénère public/icon.png + largeIcon.png
```

`public/appinfo.json` et les icônes sont copiés tels quels dans `dist/` par
Vite, donc `ares-package dist` suffit.

## Architecture

```
src/
├── api/
│   ├── http.js        # fetch + timeout + proxy dev
│   ├── xtream.js      # client Xtream Codes (player_api.php : live, VOD, séries)
│   ├── m3u.js         # parseur M3U (10k chaînes ≈ 20 ms) + classification TV/Films/Séries
│   └── provider.js    # sections normalisées {categories, items} + stratégie de cache
├── storage/
│   ├── db.js          # wrapper IndexedDB → Promises
│   ├── cache.js       # stale-while-revalidate (hash de contenu)
│   ├── credentials.js # comptes en localStorage, reconnexion auto
│   └── positions.js   # reprise de lecture (position par film/épisode)
├── navigation/
│   └── dpad.js        # keymap télécommande LG + pile de handlers + useDpad
├── player/
│   └── engines.js     # hls.js / mpegts.js / <video> natif, imports dynamiques
├── components/
│   ├── VirtualList.jsx # liste fenêtrée pilotée par l'index de focus
│   └── VirtualGrid.jsx # grille de posters fenêtrée (même principe, 2D)
├── screens/
│   ├── LoginScreen.jsx  # Xtream Codes ou M3U
│   ├── BrowseScreen.jsx # onglets TV/Films/Séries + catégories + items
│   ├── MovieScreen.jsx  # fiche film : synopsis/casting (get_vod_info), Reprendre
│   ├── SeriesScreen.jsx # fiche série : saisons + épisodes (get_series_info)
│   └── PlayerScreen.jsx # lecture plein écran, zapping, overlay, reprise
├── styles/global.css  # thème sombre, scène 1920x1080
├── App.jsx            # boot : compte actif → Browse, sinon Login
└── main.jsx
```

### Sections TV / Films / Séries

- **Xtream** : trois collections cachées séparément (`live:`, `vod:`, `series:`),
  chargées à la première visite de l'onglet. Les films sont lisibles
  directement (`/movie/...{container_extension}`), les séries attendent la
  fiche épisodes (Phase 3, `get_series_info`).
- **M3U** : la playlist n'est téléchargée qu'une fois, classée par URL
  (`/movie/`, `/series/`, extension vidéo → VOD) et cachée en un seul blob ;
  chaque onglet y pioche sa section.

### Player

Moteur choisi d'après l'URL : `.m3u8` → hls.js, `.ts` → mpegts.js (live MSE),
sinon `<video src>` natif (le pipeline webOS gère mp4/mkv). Pour le live
Xtream, échec HLS → bascule auto sur le flux `.ts`. hls.js et mpegts.js sont
des chunks lazy préchargés en arrière-plan (`warmPlayerEngines`) : le boot
n'en dépend pas.

**Zapping sans préchargement, c'est voulu** : les abonnements Xtream sont
presque toujours limités à `max_connections=1` — précharger le flux adjacent
ferait rejeter la connexion en cours. À la place : les appuis P+/P- ne font
qu'un setState (overlay instantané), le moteur ne (re)charge que 300 ms après
le dernier appui, et le moteur précédent est détruit avant d'attacher le
suivant.

En dev navigateur, tout est proxifié (HLS via `xhrSetup`, `.ts` et VOD via le
proxy streamé) : la lecture complète se teste sur PC. Seule différence TV :
les codecs — Chrome desktop lit H.264/mp4 mais pas certains mkv que le
pipeline webOS accepte. L'autoplay bloqué avant interaction retombe en
lecture muette.

### Fiches détail & reprise de lecture

- Fiche film (Xtream) : `get_vod_info` avec cache SWR (revisite instantanée),
  boutons Reprendre / Lire du début. Mode dégradé si l'API échoue sans cache.
- Fiche série (Xtream) : `get_series_info`, sélecteur de saison + épisodes ;
  le zapping du player enchaîne les épisodes de la saison.
- En M3U, films et épisodes se lancent directement (pas de métadonnées côté
  playlist) — la reprise fonctionne quand même.
- Positions stockées dans le store `kv` d'IndexedDB (`pos:{compte}:{item}`),
  sauvées toutes les 5 s + au démontage, effacées à 95 % de visionnage ;
  reprise auto au lancement (seek après `loadedmetadata`).

### Choix de perf (les invariants à préserver)

- **Cache en blob** : une collection (ex. toutes les chaînes d'un compte) est
  stockée comme UN enregistrement IndexedDB. Lecture au boot = 1 `get`.
- **Stale-while-revalidate** : le cache s'affiche immédiatement, le refresh
  tourne en arrière-plan et ne déclenche un re-render que si le hash du
  contenu a changé.
- **Virtualisation par focus** : pas de scroll natif ; la fenêtre rendue
  (~18 lignes) est dérivée de l'index focalisé, décalée par `transform`.
  1 touche = 1 setState = re-render de la fenêtre seulement.
- **Focus D-pad en state** : aucun calcul de focus spatial, aucune mesure DOM.
  Chaque écran est une petite machine à états (zone active + index).
- **Scène fixe 1920x1080** (`.stage`) : scale(1) sur TV, mise à l'échelle en
  dev — tout le design est en px "TV".

## Roadmap

- [x] Phase 1 — auth Xtream + M3U, cache, reconnexion auto, scaffold webOS
- [x] Phase 2 — player hls.js/mpegts.js, zapping rapide, sections TV/Films/Séries
- [x] Phase 3 — grilles de posters, fiches film/série, reprise de lecture
- [ ] Phase 4 — EPG (XMLTV)
- [ ] Phase 5 — recherche instantanée, favoris, mini-preview

// Génère public/icon.png (80x80) et public/largeIcon.png (130x130) requis par
// appinfo.json, sans dépendance : rendu pixel par pixel + encodage PNG manuel.
// Visuel : carré arrondi en dégradé violet + triangle "play" blanc.
// Usage : npm run icons
import { deflateSync } from 'node:zlib'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')

const TOP = [0x8b, 0x5c, 0xf6] // violet clair
const BOTTOM = [0x4c, 0x1d, 0x95] // violet foncé
const WHITE = [0xff, 0xff, 0xff]

const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c >>> 0
}

const crc32 = (buf) => {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  data.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

const encodePng = (size, rgba) => {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type RGBA
  // Une scanline PNG = 1 octet de filtre (0 = none) + les pixels
  const raw = Buffer.alloc(size * (1 + size * 4))
  for (let y = 0; y < size; y++) {
    rgba.copy(raw, y * (1 + size * 4) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const inRoundedRect = (x, y, size, radius) => {
  const cx = x < radius ? radius : x > size - radius ? size - radius : null
  const cy = y < radius ? radius : y > size - radius ? size - radius : null
  if (cx === null || cy === null) return true
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2
}

const inPlayTriangle = (x, y, size) => {
  // Triangle pointant à droite, centré, légèrement décalé vers la droite
  const left = size * 0.38
  const right = size * 0.72
  const halfH = size * 0.2
  if (x < left || x > right) return false
  const t = (x - left) / (right - left)
  return Math.abs(y - size / 2) <= halfH * (1 - t)
}

const render = (size) => {
  const rgba = Buffer.alloc(size * size * 4)
  const radius = size * 0.19
  const SS = 4 // sous-échantillonnage 4x4 pour l'anti-aliasing
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let alpha = 0
      let tri = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS
          const py = y + (sy + 0.5) / SS
          if (!inRoundedRect(px, py, size, radius)) continue
          alpha++
          if (inPlayTriangle(px, py, size)) tri++
        }
      }
      const total = SS * SS
      const t = y / size
      const bg = TOP.map((c, i) => c + (BOTTOM[i] - c) * t)
      const triRatio = alpha ? tri / alpha : 0
      const o = (y * size + x) * 4
      for (let i = 0; i < 3; i++) {
        rgba[o + i] = Math.round(bg[i] + (WHITE[i] - bg[i]) * triRatio)
      }
      rgba[o + 3] = Math.round((alpha / total) * 255)
    }
  }
  return encodePng(size, rgba)
}

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(join(OUT_DIR, 'icon.png'), render(80))
writeFileSync(join(OUT_DIR, 'largeIcon.png'), render(130))
console.log('icons écrites dans public/ (icon.png 80x80, largeIcon.png 130x130)')

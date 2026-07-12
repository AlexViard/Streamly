// FNV-1a 32 bits — suffisant pour détecter un changement de contenu de playlist
// (~2-5 Mo de JSON hashés en quelques ms, même sur TV).
export function hashStr(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

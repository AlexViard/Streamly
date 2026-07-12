// Liste fenêtrée pilotée par l'index de focus D-pad — pas de scroll natif,
// pas de scroll events : la position de la fenêtre est dérivée de focusedIndex.
// Seules ~visibleCount + 2*overscan lignes existent dans le DOM, quel que soit
// items.length (10 000+ inclus). Le décalage se fait par transform (composité
// GPU, pas de reflow).
import { useMemo } from 'react'

export function VirtualList({
  items,
  itemHeight, // en px
  visibleCount,
  focusedIndex,
  renderItem, // (item, index, isFocused) => nœud React
  getKey, // (item, index) => key stable
  overscan = 3,
  className = '',
}) {
  const maxStart = Math.max(0, items.length - visibleCount)
  // La ligne focalisée reste centrée tant qu'on n'est pas en bord de liste
  const windowStart = Math.max(
    0,
    Math.min(maxStart, focusedIndex - Math.floor(visibleCount / 2)),
  )
  const first = Math.max(0, windowStart - overscan)
  const last = Math.min(items.length, windowStart + visibleCount + overscan)

  const slice = useMemo(() => items.slice(first, last), [items, first, last])

  return (
    <div
      className={`vlist ${className}`}
      style={{ height: visibleCount * itemHeight }}
    >
      <div
        className="vlist-inner"
        style={{
          transform: `translateY(${(first - windowStart) * itemHeight}px)`,
        }}
      >
        {slice.map((item, i) => {
          const index = first + i
          return (
            <div
              key={getKey ? getKey(item, index) : index}
              style={{ height: itemHeight }}
            >
              {renderItem(item, index, index === focusedIndex)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

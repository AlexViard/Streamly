// Grille de posters fenêtrée, même principe que VirtualList : la fenêtre
// rendue est dérivée de l'index focalisé (par lignes entières), décalée par
// transform. Seules visibleRows + 2*overscanRows lignes existent dans le DOM.
import { useMemo } from 'react'

export function VirtualGrid({
  items,
  columns,
  rowHeight, // en px
  visibleRows,
  focusedIndex,
  renderItem, // (item, index, isFocused) => nœud React
  getKey,
  overscanRows = 1,
  className = '',
}) {
  const rowCount = Math.ceil(items.length / columns)
  const maxStart = Math.max(0, rowCount - visibleRows)
  const focusedRow = Math.floor(focusedIndex / columns)
  const windowStart = Math.max(
    0,
    Math.min(maxStart, focusedRow - Math.floor(visibleRows / 2)),
  )
  const firstRow = Math.max(0, windowStart - overscanRows)
  const lastRow = Math.min(rowCount, windowStart + visibleRows + overscanRows)

  const slice = useMemo(
    () => items.slice(firstRow * columns, lastRow * columns),
    [items, firstRow, lastRow, columns],
  )

  return (
    <div
      className={`vlist ${className}`}
      style={{ height: visibleRows * rowHeight }}
    >
      <div
        className="vlist-inner vgrid-inner"
        style={{
          transform: `translateY(${(firstRow - windowStart) * rowHeight}px)`,
          gridTemplateColumns: `repeat(${columns}, 1fr)`,
        }}
      >
        {slice.map((item, i) => {
          const index = firstRow * columns + i
          return (
            <div
              key={getKey ? getKey(item, index) : index}
              style={{ height: rowHeight }}
            >
              {renderItem(item, index, index === focusedIndex)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

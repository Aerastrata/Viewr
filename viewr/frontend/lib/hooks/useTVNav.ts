'use client'

import { useEffect } from 'react'

/**
 * Global D-pad navigation for TV layout.
 *
 * Convention:
 *   - Every focusable row wrapper has data-tv-row="<number>"
 *   - Every focusable card inside has data-tv-item and tabIndex={0}
 *
 * Arrow keys move focus; the browser scroll follows automatically via
 * scrollIntoView. Enter is left to the browser default (click).
 */
export function useTVNav() {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const HANDLED = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
      if (!HANDLED.includes(e.key)) return

      const focused = document.activeElement as HTMLElement | null
      if (!focused) return

      // Find the row the focused element belongs to
      const row = focused.closest<HTMLElement>('[data-tv-row]')
      if (!row) return

      e.preventDefault()

      const rowIdx = parseInt(row.dataset.tvRow ?? '0', 10)
      const allRows = Array.from(
        document.querySelectorAll<HTMLElement>('[data-tv-row]'),
      ).sort((a, b) => parseInt(a.dataset.tvRow!) - parseInt(b.dataset.tvRow!))

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const items = focusableItems(row)
        const idx = items.indexOf(focused)
        const next = e.key === 'ArrowRight' ? items[idx + 1] : items[idx - 1]
        if (next) {
          next.focus()
          next.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
        }
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const targetIdx = e.key === 'ArrowDown' ? rowIdx + 1 : rowIdx - 1
        const targetRow = allRows.find(r => parseInt(r.dataset.tvRow!) === targetIdx)
        if (!targetRow) return

        // Try to land on the same column index; fall back to first item
        const currentItems = focusableItems(row)
        const currentCol = currentItems.indexOf(focused)
        const targetItems = focusableItems(targetRow)
        const target = targetItems[currentCol] ?? targetItems[0]
        if (target) {
          target.focus()
          target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

function focusableItems(row: HTMLElement): HTMLElement[] {
  return Array.from(row.querySelectorAll<HTMLElement>('[data-tv-item]'))
}

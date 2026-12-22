'use client'

import { useEffect, useRef, useState } from 'react'
import { ZoomIn } from 'lucide-react'

const VIEW = 256 // square viewport + output size in px

/**
 * Crop/zoom an uploaded image into a square avatar. The image is scaled to
 * "cover" the viewport at zoom 1; the user can zoom (1–3x) and drag to
 * reposition. Export draws the exact same transform onto a 256×256 canvas, so
 * the saved picture matches the preview, and is returned as a JPEG data URL.
 */
export function AvatarEditor({
  file,
  onSave,
  onCancel,
}: {
  file: File
  onSave: (dataUrl: string) => void
  onCancel: () => void
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      setImg(image)
      const cover = Math.max(VIEW / image.naturalWidth, VIEW / image.naturalHeight)
      const dw = image.naturalWidth * cover
      const dh = image.naturalHeight * cover
      setZoom(1)
      setOffset({ x: (VIEW - dw) / 2, y: (VIEW - dh) / 2 })
    }
    image.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  if (!img) return null

  const cover = Math.max(VIEW / img.naturalWidth, VIEW / img.naturalHeight)
  const scale = cover * zoom
  const dw = img.naturalWidth * scale
  const dh = img.naturalHeight * scale

  function clamp(o: { x: number; y: number }) {
    return {
      x: Math.min(0, Math.max(VIEW - dw, o.x)),
      y: Math.min(0, Math.max(VIEW - dh, o.y)),
    }
  }

  function onZoom(z: number) {
    // Keep the viewport center anchored while zooming.
    const oldScale = cover * zoom
    const cx = (VIEW / 2 - offset.x) / oldScale
    const cy = (VIEW / 2 - offset.y) / oldScale
    const newScale = cover * z
    setZoom(z)
    setOffset(clamp({ x: VIEW / 2 - cx * newScale, y: VIEW / 2 - cy * newScale }))
  }

  function onPointerDown(e: React.PointerEvent) {
    drag.current = { x: e.clientX - offset.x, y: e.clientY - offset.y }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return
    setOffset(clamp({ x: e.clientX - drag.current.x, y: e.clientY - drag.current.y }))
  }
  function onPointerUp() { drag.current = null }

  function save() {
    const canvas = document.createElement('canvas')
    canvas.width = VIEW
    canvas.height = VIEW
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img!, offset.x, offset.y, dw, dh)
    onSave(canvas.toDataURL('image/jpeg', 0.85))
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-yt-border bg-yt-bg-card p-5">
        <h3 className="mb-4 text-center font-medium text-yt-text">Adjust profile picture</h3>
        <div
          className="relative mx-auto cursor-move touch-none overflow-hidden rounded-full bg-black"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.src}
            alt="crop preview"
            draggable={false}
            className="absolute max-w-none select-none"
            style={{ left: offset.x, top: offset.y, width: dw, height: dh }}
          />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <ZoomIn size={18} className="text-yt-text-muted" />
          <input
            type="range" min={1} max={3} step={0.01} value={zoom}
            onChange={e => onZoom(parseFloat(e.target.value))}
            className="flex-1 accent-blue-500"
          />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onCancel} className="rounded-full px-4 py-2 text-sm text-yt-text hover:bg-yt-bg-hover">Cancel</button>
          <button onClick={save} className="rounded-full bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500">Save</button>
        </div>
      </div>
    </div>
  )
}

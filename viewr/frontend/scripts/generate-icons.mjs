/**
 * Generates PNG icons for the PWA manifest from the SVG source.
 * Requires: npm install -D sharp   (or use the copy already bundled with Next.js)
 *
 * Usage: node scripts/generate-icons.mjs
 */
import { readFileSync, mkdirSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root      = join(__dirname, '..')
const iconsDir  = join(root, 'public', 'icons')

mkdirSync(iconsDir, { recursive: true })

let sharp
try {
  sharp = (await import('sharp')).default
} catch {
  // Fall back to the copy bundled inside Next.js
  sharp = (await import(join(root, 'node_modules', 'next', 'dist', 'server', 'lib', 'sharp.js'))).default
}

const svg = readFileSync(join(iconsDir, 'icon.svg'))

const SIZES = [
  { name: 'icon-192.png',           size: 192 },
  { name: 'icon-512.png',           size: 512 },
  { name: 'icon-maskable-512.png',  size: 512, padding: 80 }, // safe-area padding for maskable
  { name: 'apple-touch-icon.png',   size: 180 },
]

for (const { name, size, padding = 0 } of SIZES) {
  const innerSize = size - padding * 2
  await sharp(svg)
    .resize(innerSize, innerSize)
    .extend({ top: padding, bottom: padding, left: padding, right: padding, background: '#0f0f0f' })
    .png()
    .toFile(join(iconsDir, name))
  console.log(`✓ ${name}`)
}

console.log('Icons generated in public/icons/')

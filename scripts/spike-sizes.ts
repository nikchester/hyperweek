// Prints the gzip size of the JavaScript each DnD spike page loads (#5).
// Run after `npm run build`: node scripts/spike-sizes.ts
//
// "page JS" = entry script + all modulepreloads of the built HTML (React,
// shared shell, the variant). "over own" = page JS minus the own-pointer
// variant page: the extra cost of choosing a library.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const dist = join(import.meta.dirname, '..', 'dist')
const pages = ['dnd-pointer', 'dnd-kit', 'dnd-pangea']

function pageJs(page: string): { files: string[]; gzip: number } {
  const html = readFileSync(join(dist, 'spikes', `${page}.html`), 'utf8')
  const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1] ?? '')
  const gzip = files.reduce((sum, f) => sum + gzipSync(readFileSync(join(dist, f)), { level: 9 }).length, 0)
  return { files, gzip }
}

const kb = (n: number) => (n / 1024).toFixed(1)
const sizes = pages.map((p) => ({ page: p, ...pageJs(p) }))
const base = sizes[0]?.gzip ?? 0

console.log('| Page | JS files | page JS gzip, KB | over own, KB |')
console.log('|---|---|---|---|')
for (const s of sizes) {
  console.log(`| ${s.page} | ${s.files.length} | ${kb(s.gzip)} | ${kb(s.gzip - base)} |`)
}

import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkLayers } from '../../scripts/check-layers.ts'

const repoRoot = resolve(import.meta.dirname, '../..')
const script = join(repoRoot, 'scripts/check-layers.ts')
const roots: string[] = []

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'check-layers-'))
  roots.push(root)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

function messages(files: Record<string, string>): string[] {
  return checkLayers(fixture(files)).map((v) => `${v.file}:${v.line}: ${v.message}`)
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('check-layers', () => {
  it('passes on the repository itself', () => {
    expect(checkLayers(repoRoot)).toEqual([])
  })

  it('accepts allowed edges', () => {
    expect(
      messages({
        'src/core/hlc.ts': "import { generateKeyBetween } from 'fractional-indexing'\nexport const x = generateKeyBetween(null, null)\nexport const d = new Date(0)\n",
        'src/core/merge.ts': "import { x } from './hlc'\nexport type { Ctx } from './ctx'\nexport const y = x\n",
        'src/store/idb.ts': "import { openDB } from 'idb'\nimport { y } from '../core/merge'\nexport { openDB, y }\n",
        'src/sync/engine.ts': "import '../store/idb'\nimport '../core/merge'\n",
        'src/platform/persist.ts': "import '../core/merge'\nexport const ok = navigator.storage\n",
        'src/i18n/en.ts': "import { ru } from './ru'\nexport const en = ru\n",
        'src/app/main.tsx': "import '../sync/engine'\nimport '../platform/persist'\nimport '../i18n/en'\nimport './App.css'\n",
        'worker/src/index.ts': "import { x } from './util'\nexport default x\n",
        'spikes/auth.ts': "import './shared'\nimport 'idb'\n",
      }),
    ).toEqual([])
  })

  it('rejects forbidden layer edges', () => {
    expect(
      messages({
        'src/core/a.ts': "import '../store/idb'\n",
        'src/store/idb.ts': "import '../sync/engine'\n",
        'src/sync/engine.ts': "export * from '../platform/auth'\n",
        'src/platform/auth.ts': "import { t } from '../i18n/en'\nexport { t }\n",
        'src/i18n/en.ts': "export { x } from '../core/a'\n",
        'src/core/b.ts': "const m = await import('../app/main')\nexport { m }\n",
      }),
    ).toEqual([
      "src/core/a.ts:1: src/core must not import src/store ('../store/idb')",
      "src/core/b.ts:1: src/core must not import src/app ('../app/main')",
      "src/i18n/en.ts:1: src/i18n must not import src/core ('../core/a')",
      "src/platform/auth.ts:1: src/platform must not import src/i18n ('../i18n/en')",
      "src/store/idb.ts:1: src/store must not import src/sync ('../sync/engine')",
      "src/sync/engine.ts:1: src/sync must not import src/platform ('../platform/auth')",
    ])
  })

  it('rejects npm packages in core except fractional-indexing', () => {
    expect(
      messages({
        'src/core/a.ts': "import { openDB } from 'idb'\nimport type { FC } from 'react'\nimport fs = require('node:fs')\nexport { openDB, fs }\nexport type { FC }\n",
      }),
    ).toEqual([
      "src/core/a.ts:1: src/core must not import package 'idb' (allowed: fractional-indexing)",
      "src/core/a.ts:2: src/core must not import package 'react' (allowed: fractional-indexing)",
      "src/core/a.ts:3: src/core must not import package 'node:fs' (allowed: fractional-indexing)",
    ])
  })

  it('rejects clock, randomness and browser globals in core', () => {
    expect(
      messages({
        'src/core/a.ts': [
          'export const a = Date.now()',
          'export const b = new Date()',
          "export const c = Date['now']",
          'export const d = Math.random()',
          'export const e = crypto.randomUUID()',
          'export const f = window.localStorage',
          'export const g = indexedDB',
          'export const h = performance.now()',
          'export const i = navigator.language',
          'export const j = Date()',
          'export const k = { localStorage }',
        ].join('\n'),
      }),
    ).toEqual([
      'src/core/a.ts:1: src/core must not use Date.now; take it from Ctx',
      'src/core/a.ts:2: src/core must not use new Date() without arguments; use ctx.now / ctx.today',
      'src/core/a.ts:3: src/core must not use Date.now; take it from Ctx',
      'src/core/a.ts:4: src/core must not use Math.random; take it from Ctx',
      "src/core/a.ts:5: src/core must not use 'crypto'; pass the value in through Ctx",
      "src/core/a.ts:6: src/core must not use 'window'; pass the value in through Ctx",
      "src/core/a.ts:7: src/core must not use 'indexedDB'; pass the value in through Ctx",
      "src/core/a.ts:8: src/core must not use 'performance'; pass the value in through Ctx",
      "src/core/a.ts:9: src/core must not use 'navigator'; pass the value in through Ctx",
      'src/core/a.ts:10: src/core must not call Date(); use ctx.now / ctx.today',
      "src/core/a.ts:11: src/core must not use 'localStorage'; pass the value in through Ctx",
    ])
  })

  it('ignores banned names used as property keys or in comments', () => {
    expect(
      messages({
        'src/core/a.ts': [
          '// Date.now() and window are fine in comments',
          "const s = 'Date.now() in a string'",
          'const o = { window: 1, now: 2, crypto: 3 }',
          'export const r = [s, o.window, o.now, o.crypto, new Date(0)]',
          'export interface Ctx { now: number; crypto?: string }',
        ].join('\n'),
      }),
    ).toEqual([])
  })

  it('rejects files outside a known layer and imports leaving src', () => {
    expect(
      messages({
        'src/main.tsx': 'export {}\n',
        'src/misc/x.ts': 'export {}\n',
        'src/app/a.ts': "import '../../worker/src/index'\n",
      }),
    ).toEqual([
      "src/app/a.ts:1: src/app must not import outside src layers ('../../worker/src/index')",
      'src/main.tsx:1: file is outside a known layer; place it in src/{core,store,sync,platform,i18n,app}/',
      'src/misc/x.ts:1: file is outside a known layer; place it in src/{core,store,sync,platform,i18n,app}/',
    ])
  })

  it('keeps worker and spikes standalone', () => {
    expect(
      messages({
        'worker/src/index.ts': "import '../../src/core/hlc'\n",
        'spikes/dnd.tsx': "import App from '../src/app/App'\nexport default App\n",
      }),
    ).toEqual([
      "spikes/dnd.tsx:1: spikes/ must not import outside itself ('../src/app/App')",
      "worker/src/index.ts:1: worker/ must not import outside itself ('../../src/core/hlc')",
    ])
  })

  it('exits non-zero from the CLI on a seeded violation', () => {
    const bad = fixture({ 'src/core/clock.ts': 'export const now = () => Date.now()\n' })
    const failed = spawnSync(process.execPath, [script, bad], { encoding: 'utf8' })
    expect(failed.status).toBe(1)
    expect(failed.stderr).toContain('src/core/clock.ts:1: src/core must not use Date.now')

    const good = fixture({ 'src/core/clock.ts': 'export const at = (ctx: { now: number }) => ctx.now\n' })
    const passed = spawnSync(process.execPath, [script, good], { encoding: 'utf8' })
    expect(passed.status).toBe(0)
  })
})

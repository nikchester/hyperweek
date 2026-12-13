// Layer-boundary check (docs/plan.md, "Layers"). Run by `npm run lint`.
//
// - Every file under src/ belongs to a layer: src/<layer>/...
// - A layer imports only from the layers listed in ALLOWED.
// - src/core imports no npm package except those in CORE_PACKAGES and
//   never reads the clock, randomness or browser globals: time, ids and the
//   device id come through Ctx.
// - worker/ and spikes/ stand alone: they import nothing outside themselves.
//
// Usage: node scripts/check-layers.ts [rootDir]

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { parseSync } from 'oxc-parser'

export interface Violation {
  file: string
  line: number
  message: string
}

const LAYERS = ['core', 'store', 'sync', 'platform', 'i18n', 'app'] as const
type Layer = (typeof LAYERS)[number]

const ALLOWED: Record<Layer, readonly Layer[]> = {
  core: ['core'],
  store: ['core', 'store'],
  sync: ['core', 'store', 'sync'],
  platform: ['core', 'platform'],
  i18n: ['i18n'],
  app: LAYERS,
}

const CORE_PACKAGES = new Set(['fractional-indexing'])

const CORE_BANNED_GLOBALS = new Set([
  'window',
  'self',
  'globalThis',
  'document',
  'navigator',
  'location',
  'indexedDB',
  'localStorage',
  'sessionStorage',
  'crypto',
  'performance',
  'fetch',
  'XMLHttpRequest',
  'setTimeout',
  'setInterval',
  'process',
])

const CORE_BANNED_MEMBERS: Record<string, readonly string[]> = {
  Date: ['now'],
  Math: ['random'],
}

const STANDALONE_DIRS = ['worker', 'spikes'] as const
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'])
const SKIP_DIRS = new Set(['node_modules', 'dist'])

type Area = { kind: 'layer'; layer: Layer } | { kind: 'standalone'; dir: string } | { kind: 'unknown' }

interface Node {
  type: string
  start: number
  [key: string]: unknown
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'
}

function areaOf(relPath: string): Area | null {
  const parts = relPath.split('/')
  const [top, second] = parts
  if (top === 'src') {
    if (parts.length > 2 && (LAYERS as readonly string[]).includes(second ?? '')) {
      return { kind: 'layer', layer: second as Layer }
    }
    return { kind: 'unknown' }
  }
  if ((STANDALONE_DIRS as readonly string[]).includes(top ?? '')) return { kind: 'standalone', dir: top as string }
  return null
}

function listFiles(dir: string): string[] {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const files: string[] = []
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...listFiles(full))
    else if (SOURCE_EXTS.has(extname(entry.name))) files.push(full)
  }
  return files
}

function walk(node: unknown, parent: Node | null, visit: (node: Node, parent: Node | null) => void): void {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, parent, visit)
    return
  }
  if (!isNode(node)) return
  visit(node, parent)
  for (const [key, value] of Object.entries(node)) {
    if (key === 'type' || key === 'start' || key === 'end') continue
    if (typeof value === 'object' && value !== null) walk(value, node, visit)
  }
}

function literalString(node: unknown): string | null {
  if (isNode(node) && node.type === 'Literal' && typeof node.value === 'string') return node.value
  if (isNode(node) && node.type === 'TemplateLiteral') {
    const quasis = node.quasis as Array<{ value: { cooked: string | null } }>
    const expressions = node.expressions as unknown[]
    if (expressions.length === 0 && quasis.length === 1) return quasis[0]?.value.cooked ?? null
  }
  return null
}

function propertyName(member: Node): string | null {
  const property = member.property
  if (!member.computed && isNode(property) && property.type === 'Identifier') return property.name as string
  if (member.computed) return literalString(property)
  return null
}

/** True when an Identifier is a variable reference rather than a property/key name. */
function isReference(node: Node, parent: Node | null): boolean {
  if (!parent) return true
  switch (parent.type) {
    case 'MemberExpression':
      return parent.property !== node || parent.computed === true
    case 'Property':
      return parent.key !== node || parent.computed === true || parent.shorthand === true
    case 'MethodDefinition':
    case 'PropertyDefinition':
    case 'AccessorProperty':
    case 'TSPropertySignature':
    case 'TSMethodSignature':
    case 'TSEnumMember':
      return parent.key !== node || parent.computed === true
    case 'ImportSpecifier':
    case 'ExportSpecifier':
    case 'LabeledStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
    case 'TSQualifiedName':
      return false
    default:
      return true
  }
}

export function checkLayers(rootDir: string): Violation[] {
  const root = resolve(rootDir)
  const violations: Violation[] = []
  const files = ['src', ...STANDALONE_DIRS].flatMap((dir) => listFiles(join(root, dir)))

  for (const file of files) {
    const rel = relative(root, file).split(sep).join('/')
    const area = areaOf(rel)
    if (!area) continue
    const source = readFileSync(file, 'utf8')
    const lineOf = (offset: number) => source.slice(0, offset).split('\n').length
    // Shorthand properties ({ window }) expose the same name as key and value; report it once.
    const reported = new Set<string>()
    const report = (offset: number, message: string) => {
      const key = `${offset}:${message}`
      if (reported.has(key)) return
      reported.add(key)
      violations.push({ file: rel, line: lineOf(offset), message })
    }

    if (area.kind === 'unknown') {
      report(0, `file is outside a known layer; place it in src/{${LAYERS.join(',')}}/`)
      continue
    }

    const parsed = parseSync(file, source)
    if (parsed.errors.length > 0) {
      report(0, `cannot parse: ${parsed.errors[0]?.message ?? 'unknown error'}`)
      continue
    }

    const checkSpecifier = (offset: number, specifier: string) => {
      const spec = specifier.split('?')[0] ?? specifier
      const isPath = spec.startsWith('.') || spec.startsWith('/')
      if (!isPath) {
        if (area.kind === 'layer' && area.layer === 'core' && !CORE_PACKAGES.has(spec)) {
          report(offset, `src/core must not import package '${spec}' (allowed: ${[...CORE_PACKAGES].join(', ')})`)
        }
        return
      }
      const target = spec.startsWith('/') ? join(root, spec) : resolve(dirname(file), spec)
      const targetRel = relative(root, target).split(sep).join('/')
      if (area.kind === 'standalone') {
        if (targetRel !== area.dir && !targetRel.startsWith(`${area.dir}/`)) {
          report(offset, `${area.dir}/ must not import outside itself ('${spec}')`)
        }
        return
      }
      const targetArea = areaOf(targetRel)
      if (!targetArea || targetArea.kind !== 'layer') {
        report(offset, `src/${area.layer} must not import outside src layers ('${spec}')`)
        return
      }
      if (!ALLOWED[area.layer].includes(targetArea.layer)) {
        report(offset, `src/${area.layer} must not import src/${targetArea.layer} ('${spec}')`)
      }
    }

    const inCore = area.kind === 'layer' && area.layer === 'core'

    walk(parsed.program, null, (node, parent) => {
      switch (node.type) {
        case 'ImportDeclaration':
        case 'ExportNamedDeclaration':
        case 'ExportAllDeclaration':
        case 'ImportExpression': {
          if (node.source == null) break
          const spec = literalString(node.source)
          if (spec === null) {
            if (inCore) report(node.start, 'src/core must not use a computed dynamic import')
          } else {
            checkSpecifier(node.start, spec)
          }
          break
        }
        case 'TSExternalModuleReference': {
          const spec = literalString(node.expression)
          if (spec !== null) checkSpecifier(node.start, spec)
          break
        }
        case 'CallExpression': {
          const callee = node.callee
          if (isNode(callee) && callee.type === 'Identifier') {
            const args = node.arguments as unknown[]
            if (callee.name === 'require') {
              const spec = literalString(args[0])
              if (spec !== null) checkSpecifier(node.start, spec)
            }
            if (inCore && callee.name === 'Date') report(node.start, 'src/core must not call Date(); use ctx.now / ctx.today')
          }
          break
        }
        case 'NewExpression': {
          const callee = node.callee
          const args = node.arguments as unknown[]
          if (inCore && isNode(callee) && callee.type === 'Identifier' && callee.name === 'Date' && args.length === 0) {
            report(node.start, 'src/core must not use new Date() without arguments; use ctx.now / ctx.today')
          }
          break
        }
        case 'MemberExpression': {
          const object = node.object
          if (!inCore || !isNode(object) || object.type !== 'Identifier') break
          const banned = CORE_BANNED_MEMBERS[object.name as string]
          const name = propertyName(node)
          if (banned && name !== null && banned.includes(name)) {
            report(node.start, `src/core must not use ${object.name as string}.${name}; take it from Ctx`)
          }
          break
        }
        case 'Identifier': {
          if (inCore && CORE_BANNED_GLOBALS.has(node.name as string) && isReference(node, parent)) {
            report(node.start, `src/core must not use '${node.name as string}'; pass the value in through Ctx`)
          }
          break
        }
      }
    })
  }

  return violations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

if (import.meta.main) {
  const violations = checkLayers(process.argv[2] ?? process.cwd())
  for (const v of violations) console.error(`${v.file}:${v.line}: ${v.message}`)
  if (violations.length > 0) {
    console.error(`check-layers: ${violations.length} violation(s)`)
    process.exit(1)
  }
  console.log('check-layers: ok')
}

// Browser API spike (#7). Plain DOM, no app code. Every check writes a
// status into `results`; "Copy results" turns them into one table row.
import './apis.css'

type Status = 'pass' | 'fail' | 'unsupported' | 'waiting' | 'not run'
type Result = { status: Status; detail: string }

const results = new Map<string, Result>()
const session = Math.random().toString(36).slice(2, 8)
const LOCK = 'hyperweek-spike-apis'
const DB = 'hyperweek-spike-apis'
const WAKE_SECONDS = 120

// --- environment -----------------------------------------------------------

function displayMode(): string {
  for (const m of ['fullscreen', 'standalone', 'minimal-ui', 'browser']) {
    if (matchMedia(`(display-mode: ${m})`).matches) return m
  }
  return 'unknown'
}

const env = {
  session,
  userAgent: navigator.userAgent,
  displayMode: displayMode(),
  iosStandalone: (navigator as Navigator & { standalone?: boolean }).standalone ?? null,
  secureContext: isSecureContext,
  navigation: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? '?',
  openedAt: new Date().toISOString(),
}

function renderEnv() {
  const el = document.getElementById('env')!
  el.innerHTML = '<h2>Environment</h2>'
  const dl = document.createElement('dl')
  for (const [k, v] of Object.entries(env)) {
    dl.append(Object.assign(document.createElement('dt'), { textContent: k }))
    dl.append(Object.assign(document.createElement('dd'), { textContent: String(v) }))
  }
  el.append(dl)
}

// --- check scaffolding -------------------------------------------------------

type Check = {
  id: string
  title: string
  how: string
  setup(ui: CheckUi): void | Promise<void>
}

type CheckUi = {
  set(status: Status, detail: string): void
  button(label: string, onClick: () => void | Promise<void>): HTMLButtonElement
  info(text: string): HTMLElement
}

function mountCheck(check: Check) {
  const box = document.createElement('article')
  box.className = 'check'
  const head = document.createElement('h3')
  head.textContent = check.title
  const status = document.createElement('p')
  status.className = 'status'
  const how = document.createElement('p')
  how.className = 'how'
  how.textContent = check.how
  const actions = document.createElement('div')
  actions.className = 'actions'
  box.append(head, how, actions, status)
  document.getElementById('tests')!.append(box)

  const ui: CheckUi = {
    set(s, detail) {
      results.set(check.id, { status: s, detail })
      status.dataset.status = s
      status.textContent = `${s.toUpperCase()}: ${detail}`
      renderOut()
    },
    button(label, onClick) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label })
      b.addEventListener('click', () => {
        Promise.resolve(onClick()).catch((e: unknown) => ui.set('fail', `error: ${errText(e)}`))
      })
      actions.append(b)
      return b
    },
    info(text) {
      const p = Object.assign(document.createElement('p'), { className: 'info', textContent: text })
      box.insertBefore(p, status)
      return p
    },
  }
  ui.set('not run', '—')
  Promise.resolve(check.setup(ui)).catch((e: unknown) => ui.set('fail', `error: ${errText(e)}`))
}

const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e))
const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
const mb = (n: number | undefined) => (n === undefined ? '?' : `${(n / 1024 / 1024).toFixed(1)} MB`)

// --- 1. storage.persist / estimate -----------------------------------------

const storageCheck: Check = {
  id: 'storage',
  title: '1. storage.persist() / estimate()',
  how: 'Shows persisted() and estimate() on load. Press "Request persist()": some browsers ask, some decide silently (Chrome uses engagement / installed state). Record the result in a tab and in the installed app.',
  async setup(ui) {
    if (!navigator.storage?.persist) return ui.set('unsupported', 'navigator.storage.persist missing')
    const describe = async (prefix: string) => {
      const persisted = await navigator.storage.persisted()
      const est = navigator.storage.estimate ? await navigator.storage.estimate() : undefined
      return `${prefix}persisted=${persisted}; usage ${mb(est?.usage)} of quota ${mb(est?.quota)}`
    }
    ui.set((await navigator.storage.persisted()) ? 'pass' : 'waiting', await describe('on load: '))
    ui.button('Request persist()', async () => {
      const granted = await navigator.storage.persist()
      ui.set(granted ? 'pass' : 'fail', await describe(`persist() → ${granted}; `))
    })
  },
}

// --- 2. Web Locks incl. steal --------------------------------------------------

const locksCheck: Check = {
  id: 'locks',
  title: '2. Web Locks (incl. steal)',
  how: 'Self-test runs on load (hold a lock, steal it in the same page, the first holder must get AbortError). Two-tab test: press "Hold lock" here, open this page in a second tab (or tab + installed app), press "Steal lock" there; this page must show "lost: stolen".',
  async setup(ui) {
    if (!navigator.locks) return ui.set('unsupported', 'navigator.locks missing')
    const self = `${LOCK}-self-${session}`
    let release!: () => void
    const first = navigator.locks.request(self, () => new Promise<void>((r) => (release = r)))
    const outcome = first.then(
      () => 'resolved (steal did not abort the holder)',
      (e: unknown) => (e instanceof DOMException && e.name === 'AbortError' ? 'AbortError' : errText(e)),
    )
    await new Promise((r) => setTimeout(r, 50))
    await navigator.locks.request(self, { steal: true }, async () => {})
    const firstResult = await Promise.race([outcome, new Promise<string>((r) => setTimeout(() => r('timeout'), 2000))])
    release?.()
    const selfOk = firstResult === 'AbortError'
    ui.set(selfOk ? 'pass' : 'fail', `self-test: holder → ${firstResult}; two-tab: not run`)

    const state = ui.info('Shared lock: not held by this page.')
    const show = async (text: string, status: Status = 'waiting') => {
      const q = await navigator.locks.query()
      const held = q.held?.filter((l) => l.name === LOCK).length ?? 0
      const queued = q.pending?.filter((l) => l.name === LOCK).length ?? 0
      state.textContent = `Shared lock: ${text} (held: ${held}, pending: ${queued})`
      ui.set(selfOk ? status : 'fail', `self-test ${selfOk ? 'ok' : 'failed'}; two-tab: ${text}`)
    }
    const hold = (steal: boolean) => {
      show(steal ? 'stealing…' : 'requested, waiting…')
      navigator.locks
        .request(LOCK, { steal }, () => {
          show('held by this page')
          return new Promise<void>(() => {}) // keep until stolen or page closes
        })
        .catch((e: unknown) => {
          const stolen = e instanceof DOMException && e.name === 'AbortError'
          show(stolen ? 'lost: stolen by another page' : `lost: ${errText(e)}`, stolen ? 'pass' : 'fail')
        })
    }
    ui.button('Hold lock', () => hold(false))
    ui.button('Steal lock', () => hold(true))
  },
}

// --- 3. Wake Lock --------------------------------------------------------------

const wakeCheck: Check = {
  id: 'wakelock',
  title: `3. Wake Lock (screen on for ${WAKE_SECONDS / 60} min)`,
  how: `Set the device auto-lock to 30 s or 1 min first. Press "Start", do not touch the screen for ${WAKE_SECONDS} s, then answer whether the screen stayed on.`,
  setup(ui) {
    if (!('wakeLock' in navigator)) return ui.set('unsupported', 'navigator.wakeLock missing')
    const timer = ui.info('')
    let releasedAt: number | null = null
    const start = ui.button('Start', async () => {
      start.disabled = true
      releasedAt = null
      const t0 = Date.now()
      const sentinel = await navigator.wakeLock.request('screen')
      sentinel.addEventListener('release', () => {
        releasedAt = Date.now()
      })
      ui.set('waiting', 'lock acquired, waiting…')
      const iv = setInterval(() => {
        const s = Math.round((Date.now() - t0) / 1000)
        timer.textContent = `${s} / ${WAKE_SECONDS} s${releasedAt ? `, released by the browser at ${Math.round((releasedAt - t0) / 1000)} s` : ''}`
        if (s < WAKE_SECONDS) return
        clearInterval(iv)
        const early = releasedAt ? `released early at ${Math.round((releasedAt - t0) / 1000)} s` : 'sentinel still active'
        void sentinel.release()
        start.disabled = false
        ui.set('waiting', `${WAKE_SECONDS} s elapsed, ${early}. Did the screen stay on?`)
        const done = (on: boolean) => {
          yes.remove()
          no.remove()
          ui.set(on && !releasedAt ? 'pass' : 'fail', `screen stayed on: ${on ? 'yes' : 'no'}; ${early}`)
        }
        const yes = ui.button('Screen stayed on', () => done(true))
        const no = ui.button('Screen turned off', () => done(false))
      }, 1000)
    })
  },
}

// --- 4. CompressionStream gzip round trip ---------------------------------------

// gzip of "Hyperweek gzip fixture ✓\n" made by Node zlib: proves interop with
// gzip produced outside the browser (Drive files, #4).
const FIXTURE_GZ = 'H4sIAAAAAAAAA/OoLEgtKk9NzVZIr8osUEjLrCgpLUpVeDRnMhcAYH8j3BsAAAA='
const FIXTURE_TEXT = 'Hyperweek gzip fixture ✓\n'

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

function sampleJson(): string {
  const recs = Array.from({ length: 3000 }, (_, i) => ({
    id: `t${i.toString(36).padStart(6, '0')}`,
    type: 'task',
    f: { title: `Task number ${i} — проверка UTF-8`, weekKey: `2026-W${String((i % 53) + 1).padStart(2, '0')}`, order: `a${i}` },
    s: { title: `000${i.toString(36)}0000device0001` },
  }))
  return JSON.stringify({ fmt: 1, minReader: 1, recs })
}

const gzipCheck: Check = {
  id: 'gzip',
  title: "4. CompressionStream('gzip') round trip",
  how: 'Runs on load: compresses a ~480 KB JSON, decompresses it and compares bytes; also decompresses a gzip fixture made by Node.',
  async setup(ui) {
    if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
      return ui.set('unsupported', 'CompressionStream/DecompressionStream missing')
    }
    const input = new TextEncoder().encode(sampleJson())
    const t0 = performance.now()
    const gz = await pipe(input, new CompressionStream('gzip'))
    const t1 = performance.now()
    const back = await pipe(gz, new DecompressionStream('gzip'))
    const t2 = performance.now()
    const same = back.length === input.length && back.every((b, i) => b === input[i])
    const magic = gz[0] === 0x1f && gz[1] === 0x8b
    const fixtureBytes = Uint8Array.from(atob(FIXTURE_GZ), (c) => c.charCodeAt(0))
    const fixture = new TextDecoder().decode(await pipe(fixtureBytes, new DecompressionStream('gzip')))
    const fixtureOk = fixture === FIXTURE_TEXT
    ui.set(
      same && magic && fixtureOk ? 'pass' : 'fail',
      `${kb(input.length)} → ${kb(gz.length)} (${((gz.length / input.length) * 100).toFixed(1)} %), gzip ${(t1 - t0).toFixed(0)} ms, gunzip ${(t2 - t1).toFixed(0)} ms; bytes identical: ${same}; gzip header: ${magic}; Node fixture: ${fixtureOk}`,
    )
  },
}

// --- 5. IndexedDB survives app kill ------------------------------------------------

type Marker = { session: string; writtenAt: number; count: number }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('kv')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function readMarker(db: IDBDatabase): Promise<Marker | undefined> {
  return new Promise((resolve, reject) => {
    const req = db.transaction('kv', 'readonly').objectStore('kv').get('marker')
    req.onsuccess = () => resolve(req.result as Marker | undefined)
    req.onerror = () => reject(req.error)
  })
}

function writeMarker(db: IDBDatabase, m: Marker): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', 'readwrite', { durability: 'strict' })
    tx.objectStore('kv').put(m, 'marker')
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

const idbCheck: Check = {
  id: 'idb',
  title: '5. IndexedDB survives app kill',
  how: 'Press "Write marker", wait for "written", then kill the app (app switcher → swipe away; desktop: close the window). Reopen this page: it must show the marker from the previous session.',
  async setup(ui) {
    if (!('indexedDB' in window)) return ui.set('unsupported', 'indexedDB missing')
    const db = await openDb()
    const found = await readMarker(db)
    if (found && found.session !== session) {
      ui.set('pass', `marker #${found.count} from session ${found.session}, written ${new Date(found.writtenAt).toLocaleString()} (navigation: ${env.navigation})`)
    } else {
      ui.set('waiting', 'no marker from an earlier session yet')
    }
    ui.button('Write marker', async () => {
      const prev = await readMarker(db)
      const m = { session, writtenAt: Date.now(), count: (prev?.count ?? 0) + 1 }
      await writeMarker(db, m)
      ui.set('waiting', `marker #${m.count} written at ${new Date(m.writtenAt).toLocaleTimeString()}; now kill and reopen the app`)
    })
  },
}

// --- 6. BroadcastChannel -------------------------------------------------------------

type Msg = { type: 'hello' | 'here'; from: string; mode: string }

const bcCheck: Check = {
  id: 'broadcast',
  title: '6. BroadcastChannel',
  how: 'Self-test runs on load (two channels in this page). Cross-context: open this page in a second tab (and, on phones, tab + installed app) and press "Ping other pages".',
  async setup(ui) {
    if (typeof BroadcastChannel === 'undefined') return ui.set('unsupported', 'BroadcastChannel missing')
    const name = `${LOCK}-self-${session}`
    const a = new BroadcastChannel(name)
    const b = new BroadcastChannel(name)
    const got = new Promise<boolean>((resolve) => {
      b.onmessage = (e) => resolve(e.data === 'ping')
      setTimeout(() => resolve(false), 1000)
    })
    a.postMessage('ping')
    const selfOk = await got
    a.close()
    b.close()

    const peers = new Map<string, string>()
    const ch = new BroadcastChannel(LOCK)
    const report = () =>
      ui.set(
        !selfOk ? 'fail' : peers.size ? 'pass' : 'waiting',
        `self-test ${selfOk ? 'ok' : 'failed'}; other pages seen: ${peers.size ? [...peers].map(([s, m]) => `${s} (${m})`).join(', ') : 'none yet'}`,
      )
    ch.onmessage = (e: MessageEvent<Msg>) => {
      if (e.data.from === session) return
      peers.set(e.data.from, e.data.mode)
      if (e.data.type === 'hello') ch.postMessage({ type: 'here', from: session, mode: env.displayMode } satisfies Msg)
      report()
    }
    const ping = () => ch.postMessage({ type: 'hello', from: session, mode: env.displayMode } satisfies Msg)
    ping()
    report()
    ui.button('Ping other pages', ping)
  },
}

// --- results export ------------------------------------------------------------------

const CHECKS = [storageCheck, locksCheck, wakeCheck, gzipCheck, idbCheck, bcCheck]

function renderOut() {
  const out = document.getElementById('out') as HTMLTextAreaElement | null
  if (!out) return
  const cell = (id: string) => {
    const r = results.get(id)
    return r ? `${r.status}: ${r.detail}`.replaceAll('|', '/') : ''
  }
  const row = `| <device> | ${env.displayMode} | ${CHECKS.map((c) => cell(c.id)).join(' | ')} |`
  out.value = `${row}\n\n${JSON.stringify({ env, results: Object.fromEntries(results) }, null, 2)}`
}

async function copyOut() {
  const out = document.getElementById('out') as HTMLTextAreaElement
  renderOut()
  try {
    await navigator.clipboard.writeText(out.value)
  } catch {
    out.select()
    document.execCommand('copy')
  }
}

renderEnv()
CHECKS.forEach(mountCheck)
document.getElementById('copy')!.addEventListener('click', () => void copyOut())

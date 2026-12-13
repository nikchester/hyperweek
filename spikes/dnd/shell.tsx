// Page chrome shared by the three DnD variants: header, event log, StrictMode root.
import { StrictMode, useSyncExternalStore, version, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './dnd.css'

type Entry = { t: string; msg: string }

let entries: Entry[] = []
const listeners = new Set<() => void>()

/** Appends a line to the on-page event log (newest first, 40 lines). */
export function log(msg: string): void {
  const t = new Date().toLocaleTimeString(undefined, { hour12: false })
  entries = [{ t, msg }, ...entries].slice(0, 40)
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

function LogPanel() {
  const list = useSyncExternalStore(subscribe, () => entries)
  return (
    <section className="log" aria-label="Event log">
      <h2>Event log</h2>
      <ol>
        {list.map((e, i) => (
          <li key={list.length - i}>
            <time>{e.t}</time> {e.msg}
          </li>
        ))}
      </ol>
    </section>
  )
}

const VARIANTS = [
  ['dnd-kit.html', '@dnd-kit/core'],
  ['dnd-pangea.html', '@hello-pangea/dnd'],
  ['dnd-pointer.html', 'own pointer events'],
] as const

function Shell({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <>
      <header className="top">
        <h1>DnD spike: {title}</h1>
        <nav>
          <a href="./dnd.html">index</a>
          {VARIANTS.map(([href, name]) => (
            <a key={href} href={`./${href}`} aria-current={name === title ? 'page' : undefined}>
              {name}
            </a>
          ))}
        </nav>
        <p className="meta">
          React {version}, StrictMode on. {hint}
        </p>
      </header>
      <main>{children}</main>
      <LogPanel />
    </>
  )
}

export function mount(title: string, hint: string, board: ReactNode): void {
  const root = document.getElementById('root')
  if (!root) throw new Error('#root missing')
  createRoot(root).render(
    <StrictMode>
      <Shell title={title} hint={hint}>
        {board}
      </Shell>
    </StrictMode>,
  )
  log(`mounted, UA: ${navigator.userAgent}`)
}

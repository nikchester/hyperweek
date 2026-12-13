// Variant C: own pointer-events module (pointer-dnd.ts) + keyboard moves.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  COLUMNS,
  COLUMN_TITLES,
  cardTitle,
  describeMove,
  findColumn,
  makeBoard,
  moveCard,
  type Board,
  type ColumnId,
} from './board.ts'
import { attachPointerDnd } from './pointer-dnd.ts'
import { log, mount } from './shell.tsx'

function PointerBoard() {
  const [board, setBoard] = useState<Board>(makeBoard)
  const [lifted, setLifted] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const boardRef = useRef(board)
  const liftStart = useRef<Board | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const cardRefs = useRef(new Map<string, HTMLButtonElement>())

  useLayoutEffect(() => {
    boardRef.current = board
  }, [board])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    log('pointer module attached')
    const detach = attachPointerDnd({
      root,
      onStart: (id, type) => log(`start ${id} (${type})`),
      onDrop: (id, target) => {
        const prev = boardRef.current
        if (!target) {
          log(`cancel ${id} (dropped outside)`)
          return
        }
        const next = moveCard(prev, id, target.col as ColumnId, target.index)
        setBoard(next)
        log(`drop ${describeMove(prev, next, id)}`)
      },
      onCancel: (id, reason) => log(`cancel ${id} (${reason})`),
    })
    return () => {
      detach()
      log('pointer module detached')
    }
  }, [])

  // Keep focus on the lifted card when it moves to another column (remount).
  useLayoutEffect(() => {
    if (lifted) cardRefs.current.get(lifted)?.focus()
  }, [board, lifted])

  const onKeyDown = (id: string, e: KeyboardEvent) => {
    const key = e.key
    if (!lifted) {
      if (key === ' ' || key === 'Enter') {
        e.preventDefault()
        liftStart.current = board
        setLifted(id)
        setAnnounce(`${cardTitle(id)} lifted. Arrows move, Space drops, Escape cancels.`)
        log(`start ${id} (keyboard)`)
      }
      return
    }
    if (lifted !== id) return
    const col = findColumn(board, id)
    if (!col) return
    const index = board[col].indexOf(id)
    const ci = COLUMNS.indexOf(col)
    let next: Board | null = null
    if (key === 'ArrowUp') next = moveCard(board, id, col, index - 1)
    else if (key === 'ArrowDown') next = moveCard(board, id, col, index + 1)
    else if (key === 'ArrowLeft' && ci > 0) next = moveCard(board, id, COLUMNS[ci - 1]!, index)
    else if (key === 'ArrowRight' && ci < COLUMNS.length - 1) next = moveCard(board, id, COLUMNS[ci + 1]!, index)
    else if (key === ' ' || key === 'Enter') {
      e.preventDefault()
      const from = liftStart.current ?? board
      setLifted(null)
      setAnnounce(`${cardTitle(id)} dropped.`)
      log(`drop ${describeMove(from, board, id)}`)
      liftStart.current = null
      return
    } else if (key === 'Escape' || key === 'Tab') {
      e.preventDefault()
      if (liftStart.current) setBoard(liftStart.current)
      setLifted(null)
      setAnnounce(`${cardTitle(id)} move cancelled.`)
      log(`cancel ${id} (keyboard)`)
      liftStart.current = null
      return
    }
    if (key.startsWith('Arrow')) e.preventDefault()
    if (next && next !== board) {
      setBoard(next)
      const to = findColumn(next, id)
      if (to) setAnnounce(`${COLUMN_TITLES[to]}, position ${next[to].indexOf(id) + 1} of ${next[to].length}.`)
    }
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => setBoard(makeBoard())}>
          Reset board
        </button>
      </div>
      <div ref={rootRef} className="board">
        {COLUMNS.map((col) => (
          <section key={col} className="column">
            <h2>
              {COLUMN_TITLES[col]} ({board[col].length})
            </h2>
            <div className="list" data-col={col}>
              {board[col].map((id) => (
                <button
                  key={id}
                  ref={(el) => {
                    if (el) cardRefs.current.set(id, el)
                    else cardRefs.current.delete(id)
                  }}
                  type="button"
                  data-card={id}
                  className={lifted === id ? 'card lifted' : 'card'}
                  aria-pressed={lifted === id}
                  onKeyDown={(e) => onKeyDown(id, e)}
                >
                  {cardTitle(id)}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="sr-only" aria-live="assertive">
        {announce}
      </p>
    </>
  )
}

mount(
  'own pointer events',
  'Touch: hold 300 ms, then drag. Keyboard: Tab to a card, Space to lift, arrows to move, Space to drop, Esc to cancel.',
  <PointerBoard />,
)

// Shared kanban model for the DnD spike (#5). Spike code: never imported by src/.

export const COLUMNS = ['todo', 'doing', 'done'] as const
export type ColumnId = (typeof COLUMNS)[number]

export const COLUMN_TITLES: Record<ColumnId, string> = {
  todo: 'To do',
  doing: 'Doing',
  done: 'Done',
}

export const CARDS_PER_COLUMN = 30

export type Board = Record<ColumnId, string[]>

export function makeBoard(): Board {
  const board = {} as Board
  for (const col of COLUMNS) {
    board[col] = Array.from(
      { length: CARDS_PER_COLUMN },
      (_, i) => `${col}-${String(i + 1).padStart(2, '0')}`,
    )
  }
  return board
}

export function cardTitle(id: string): string {
  const [col, n] = id.split('-')
  return `${COLUMN_TITLES[col as ColumnId] ?? col} card ${n}`
}

export function findColumn(board: Board, cardId: string): ColumnId | undefined {
  return COLUMNS.find((col) => board[col].includes(cardId))
}

/**
 * Moves `cardId` into `toCol` so that it ends up at `toIndex` in the
 * resulting list. Returns the same object when nothing changes.
 */
export function moveCard(board: Board, cardId: string, toCol: ColumnId, toIndex: number): Board {
  const fromCol = findColumn(board, cardId)
  if (!fromCol) return board
  const fromIndex = board[fromCol].indexOf(cardId)
  const target = fromCol === toCol ? board[toCol].filter((id) => id !== cardId) : [...board[toCol]]
  const index = Math.max(0, Math.min(toIndex, target.length))
  if (fromCol === toCol && index === fromIndex) return board
  target.splice(index, 0, cardId)
  const next = { ...board, [toCol]: target }
  if (fromCol !== toCol) next[fromCol] = board[fromCol].filter((id) => id !== cardId)
  return next
}

export function describeMove(before: Board, after: Board, cardId: string): string {
  const from = findColumn(before, cardId)
  const to = findColumn(after, cardId)
  if (!from || !to) return `${cardId}: unknown`
  if (before === after) return `${cardId}: no change`
  const kind = from === to ? 'reorder' : 'cross-column'
  return `${cardId}: ${kind} ${from}[${before[from].indexOf(cardId)}] → ${to}[${after[to].indexOf(cardId)}]`
}

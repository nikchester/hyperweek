// Variant A: @dnd-kit/core + @dnd-kit/sortable (multi-container sortable).
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useRef, useState } from 'react'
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
import { log, mount } from './shell.tsx'

const isColumn = (id: UniqueIdentifier): id is ColumnId => (COLUMNS as readonly UniqueIdentifier[]).includes(id)

function SortableCard({ id }: { id: string }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={isDragging ? 'card dragging' : 'card'}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onContextMenu={(e) => e.preventDefault()}
      {...attributes}
      {...listeners}
    >
      {cardTitle(id)}
    </button>
  )
}

function Column({ col, ids }: { col: ColumnId; ids: string[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: col })
  return (
    <section className="column">
      <h2>
        {COLUMN_TITLES[col]} ({ids.length})
      </h2>
      <div ref={setNodeRef} className={isOver ? 'list over' : 'list'}>
        <SortableContext id={col} items={ids} strategy={verticalListSortingStrategy}>
          {ids.map((id) => (
            <SortableCard key={id} id={id} />
          ))}
        </SortableContext>
      </div>
    </section>
  )
}

function KitBoard() {
  const [board, setBoard] = useState<Board>(makeBoard)
  const [activeId, setActiveId] = useState<string | null>(null)
  const startBoard = useRef<Board | null>(null)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const onDragStart = ({ active }: DragStartEvent) => {
    startBoard.current = board
    setActiveId(String(active.id))
    log(`start ${active.id}`)
  }

  // Cross-column moves happen while hovering so the target list makes room.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return
    const id = String(active.id)
    const from = findColumn(board, id)
    const to = isColumn(over.id) ? over.id : findColumn(board, String(over.id))
    if (!from || !to || from === to) return
    let index = board[to].length
    if (!isColumn(over.id)) {
      const translated = active.rect.current.translated
      const below = translated && translated.top > over.rect.top + over.rect.height / 2
      index = board[to].indexOf(String(over.id)) + (below ? 1 : 0)
    }
    setBoard(moveCard(board, id, to, index))
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const id = String(active.id)
    if (!over) {
      if (startBoard.current) setBoard(startBoard.current)
      log(`cancel ${id} (dropped outside)`)
      startBoard.current = null
      setActiveId(null)
      return
    }
    let next = board
    const col = findColumn(board, id)
    if (col && !isColumn(over.id) && findColumn(board, String(over.id)) === col) {
      next = moveCard(board, id, col, board[col].indexOf(String(over.id)))
    }
    setBoard(next)
    setActiveId(null)
    log(`drop ${startBoard.current ? describeMove(startBoard.current, next, id) : id}`)
    startBoard.current = null
  }

  const onDragCancel = () => {
    if (startBoard.current) setBoard(startBoard.current)
    log(`cancel ${activeId ?? ''}`)
    startBoard.current = null
    setActiveId(null)
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => setBoard(makeBoard())}>
          Reset board
        </button>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <div className="board">
          {COLUMNS.map((col) => (
            <Column key={col} col={col} ids={board[col]} />
          ))}
        </div>
        <DragOverlay>{activeId ? <div className="card">{cardTitle(activeId)}</div> : null}</DragOverlay>
      </DndContext>
    </>
  )
}

mount(
  '@dnd-kit/core',
  'Touch: hold 250 ms, then drag. Keyboard: Tab to a card, Space to lift, arrows to move, Space to drop, Esc to cancel.',
  <KitBoard />,
)

// Variant B: @hello-pangea/dnd (maintained fork of react-beautiful-dnd).
import { DragDropContext, Draggable, Droppable, type DragStart, type DropResult } from '@hello-pangea/dnd'
import { useState } from 'react'
import {
  COLUMNS,
  COLUMN_TITLES,
  cardTitle,
  describeMove,
  makeBoard,
  moveCard,
  type Board,
  type ColumnId,
} from './board.ts'
import { log, mount } from './shell.tsx'

function PangeaBoard() {
  const [board, setBoard] = useState<Board>(makeBoard)

  const onDragStart = (start: DragStart) => log(`start ${start.draggableId} (${start.mode})`)

  const onDragEnd = ({ draggableId, destination, reason }: DropResult) => {
    if (reason === 'CANCEL' || !destination) {
      log(`cancel ${draggableId} (${reason === 'CANCEL' ? 'Esc/cancel' : 'dropped outside'})`)
      return
    }
    const next = moveCard(board, draggableId, destination.droppableId as ColumnId, destination.index)
    setBoard(next)
    log(`drop ${describeMove(board, next, draggableId)}`)
  }

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => setBoard(makeBoard())}>
          Reset board
        </button>
      </div>
      <DragDropContext onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div className="board">
          {COLUMNS.map((col) => (
            <section key={col} className="column">
              <h2>
                {COLUMN_TITLES[col]} ({board[col].length})
              </h2>
              <Droppable droppableId={col}>
                {(drop, dropSnap) => (
                  <div
                    ref={drop.innerRef}
                    {...drop.droppableProps}
                    className={dropSnap.isDraggingOver ? 'list over' : 'list'}
                  >
                    {board[col].map((id, index) => (
                      <Draggable key={id} draggableId={id} index={index}>
                        {(drag, dragSnap) => (
                          <div
                            ref={drag.innerRef}
                            {...drag.draggableProps}
                            {...drag.dragHandleProps}
                            className={dragSnap.isDragging ? 'card lifted' : 'card'}
                            onContextMenu={(e) => e.preventDefault()}
                          >
                            {cardTitle(id)}
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {drop.placeholder}
                  </div>
                )}
              </Droppable>
            </section>
          ))}
        </div>
      </DragDropContext>
    </>
  )
}

mount(
  '@hello-pangea/dnd',
  'Touch: hold ~120 ms (library default, not configurable), then drag. Keyboard: Tab to a card, Space to lift, arrows to move, Space to drop, Esc to cancel.',
  <PangeaBoard />,
)

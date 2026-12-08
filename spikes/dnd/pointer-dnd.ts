// Variant C core: framework-free drag-and-drop on Pointer Events.
//
// DOM contract inside `root`: scroll lists carry `data-col="<id>"`, cards
// carry `data-card="<id>"`. The module owns the ghost, the drop indicator,
// the `data-over` attribute on lists and auto-scroll; the caller only
// receives start / drop / cancel callbacks and applies the move.
//
// Touch and pen: a drag starts after a long press without movement, so a
// quick swipe still scrolls natively. Once active, a non-passive `touchmove`
// listener prevents scrolling. Mouse: starts after a small movement.

export interface DropTarget {
  col: string
  /** Index in the target list with the dragged card removed. */
  index: number
}

export interface PointerDndOptions {
  root: HTMLElement
  longPressMs?: number
  touchTolerance?: number
  mouseDistance?: number
  /** Auto-scroll zone size at container edges, px. */
  edge?: number
  /** Max auto-scroll speed, px per frame. */
  maxSpeed?: number
  onStart?(cardId: string, pointerType: string): void
  onDrop(cardId: string, target: DropTarget | null): void
  onCancel?(cardId: string, reason: string): void
}

type Pending = {
  id: string
  el: HTMLElement
  pointerId: number
  type: string
  x0: number
  y0: number
  timer: number | undefined
}

type Active = {
  id: string
  el: HTMLElement
  pointerId: number
  ghost: HTMLElement
  line: HTMLElement
  dx: number
  dy: number
  list: HTMLElement | null
  target: DropTarget | null
  raf: number
}

export function attachPointerDnd(opts: PointerDndOptions): () => void {
  const {
    root,
    longPressMs = 300,
    touchTolerance = 8,
    mouseDistance = 4,
    edge = 48,
    maxSpeed = 16,
  } = opts

  let pending: Pending | null = null
  let active: Active | null = null
  let x = 0
  let y = 0

  const clearPending = () => {
    if (pending?.timer !== undefined) clearTimeout(pending.timer)
    pending = null
  }

  const activate = () => {
    if (!pending) return
    const { id, el, pointerId, type } = pending
    clearPending()
    const rect = el.getBoundingClientRect()
    const ghost = el.cloneNode(true) as HTMLElement
    ghost.classList.add('ghost')
    ghost.removeAttribute('data-card')
    ghost.removeAttribute('id')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.style.width = `${rect.width}px`
    ghost.style.left = '0'
    ghost.style.top = '0'
    const line = document.createElement('div')
    line.className = 'drop-line floating'
    line.style.display = 'none'
    document.body.append(ghost, line)
    el.classList.add('dragging')
    document.documentElement.classList.add('dnd-active')
    window.getSelection()?.removeAllRanges()
    if (type !== 'mouse') navigator.vibrate?.(10)
    active = { id, el, pointerId, ghost, line, dx: x - rect.left, dy: y - rect.top, list: null, target: null, raf: 0 }
    update()
    active.raf = requestAnimationFrame(tick)
    opts.onStart?.(id, type)
  }

  const finish = (): Active | null => {
    const a = active
    if (!a) return null
    active = null
    cancelAnimationFrame(a.raf)
    a.ghost.remove()
    a.line.remove()
    a.el.classList.remove('dragging')
    a.list?.removeAttribute('data-over')
    document.documentElement.classList.remove('dnd-active')
    return a
  }

  const cancel = (reason: string) => {
    const a = finish()
    if (a) opts.onCancel?.(a.id, reason)
  }

  // Recomputes ghost position, hovered list, target index and indicator.
  const update = () => {
    const a = active
    if (!a) return
    a.ghost.style.transform = `translate(${x - a.dx}px, ${y - a.dy}px)`
    const hit = document.elementFromPoint(x, y)
    const list = hit instanceof Element ? hit.closest<HTMLElement>('[data-col]') : null
    if (list !== a.list) {
      a.list?.removeAttribute('data-over')
      list?.setAttribute('data-over', '')
      a.list = list
    }
    if (!list || !root.contains(list)) {
      a.target = null
      a.line.style.display = 'none'
      return
    }
    const cards = [...list.querySelectorAll<HTMLElement>('[data-card]')].filter((c) => c !== a.el)
    let index = 0
    for (const c of cards) {
      const r = c.getBoundingClientRect()
      if (y > r.top + r.height / 2) index++
      else break
    }
    a.target = { col: list.dataset.col ?? '', index }
    const lr = list.getBoundingClientRect()
    const ref = cards[index]
    const prev = cards[index - 1]
    let lineY = ref
      ? ref.getBoundingClientRect().top - 3
      : prev
        ? prev.getBoundingClientRect().bottom + 1
        : lr.top + 4
    lineY = Math.max(lr.top, Math.min(lineY, lr.bottom - 3))
    Object.assign(a.line.style, {
      display: 'block',
      width: `${lr.width - 8}px`,
      transform: `translate(${lr.left + 4}px, ${lineY}px)`,
    })
  }

  const speed = (dist: number) => Math.ceil(maxSpeed * (1 - Math.max(0, dist) / edge))

  // Auto-scroll: hovered list first, then the window.
  const tick = () => {
    const a = active
    if (!a) return
    let scrolled = false
    const list = a.list
    if (list) {
      const r = list.getBoundingClientRect()
      const before = list.scrollTop
      if (y < r.top + edge) list.scrollTop -= speed(y - r.top)
      else if (y > r.bottom - edge) list.scrollTop += speed(r.bottom - y)
      scrolled = list.scrollTop !== before
    }
    if (!scrolled) {
      const before = window.scrollY
      if (y < edge) window.scrollBy(0, -speed(y))
      else if (y > window.innerHeight - edge) window.scrollBy(0, speed(window.innerHeight - y))
      scrolled = window.scrollY !== before
    }
    if (scrolled) update()
    a.raf = requestAnimationFrame(tick)
  }

  const onPointerDown = (e: PointerEvent) => {
    if (active || pending || !e.isPrimary) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-card]') : null
    if (!el || !root.contains(el)) return
    x = e.clientX
    y = e.clientY
    pending = {
      id: el.dataset.card ?? '',
      el,
      pointerId: e.pointerId,
      type: e.pointerType,
      x0: x,
      y0: y,
      timer: e.pointerType === 'mouse' ? undefined : window.setTimeout(activate, longPressMs),
    }
  }

  const onPointerMove = (e: PointerEvent) => {
    if (pending && e.pointerId === pending.pointerId) {
      x = e.clientX
      y = e.clientY
      const dist = Math.hypot(x - pending.x0, y - pending.y0)
      if (pending.type === 'mouse') {
        if (dist > mouseDistance) activate()
      } else if (dist > touchTolerance) {
        clearPending() // user is scrolling
      }
      return
    }
    if (active && e.pointerId === active.pointerId) {
      x = e.clientX
      y = e.clientY
      update()
    }
  }

  const onPointerUp = (e: PointerEvent) => {
    if (pending && e.pointerId === pending.pointerId) clearPending()
    if (active && e.pointerId === active.pointerId) {
      update()
      const a = finish()
      if (a) opts.onDrop(a.id, a.target)
    }
  }

  const onPointerCancel = (e: PointerEvent) => {
    if (pending && e.pointerId === pending.pointerId) clearPending()
    if (active && e.pointerId === active.pointerId) cancel('pointercancel')
  }

  const onTouchMove = (e: TouchEvent) => {
    if (active && e.cancelable) e.preventDefault()
  }

  const onContextMenu = (e: Event) => {
    if (pending || active) e.preventDefault()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (active && e.key === 'Escape') {
      e.preventDefault()
      cancel('Escape')
    }
  }

  const onHide = () => {
    clearPending()
    cancel('page hidden')
  }

  const onVisibility = () => {
    if (document.hidden) onHide()
  }

  root.addEventListener('pointerdown', onPointerDown)
  root.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
  window.addEventListener('touchmove', onTouchMove, { passive: false })
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('blur', onHide)
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    clearPending()
    finish()
    root.removeEventListener('pointerdown', onPointerDown)
    root.removeEventListener('contextmenu', onContextMenu)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerCancel)
    window.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('blur', onHide)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

# Spike #5: drag-and-drop on touch screens

Goal: pick the DnD approach for the Week board. The same board is built
three times: 3 columns × 30 cards, and each column is its own scroll
container inside a scrolling page. React 19 runs in `StrictMode` on all
pages.

| Variant | Page | Code | Touch start |
|---|---|---|---|
| A. `@dnd-kit/core` 6.3.1 + `@dnd-kit/sortable` 10.0.0 | `/spikes/dnd-kit.html` | `spikes/dnd/kit.tsx` | `TouchSensor`, hold 250 ms, tolerance 8 px |
| B. `@hello-pangea/dnd` 18.0.1 | `/spikes/dnd-pangea.html` | `spikes/dnd/pangea.tsx` | built-in long press 120 ms; the library does not expose this as an option (`timeForLongPress` constant) |
| C. Own pointer-events module | `/spikes/dnd-pointer.html` | `spikes/dnd/pointer-dnd.ts`, `spikes/dnd/pointer.tsx` | hold 300 ms, tolerance 8 px; once the drag starts, a non-passive `touchmove` listener blocks scrolling |

Index page: `/spikes/dnd.html`. All three pages use the same card CSS
(`user-select: none`, `-webkit-touch-callout: none`,
`touch-action: manipulation`), so the iOS selection check compares the
libraries, not the styles. Each page has an event log at the bottom: it
records start, drop with the source and target position, cancel with the
reason, and the user agent.

Constraints that shaped the layout:

- `@hello-pangea/dnd` does not support nested scroll containers. It warns
  "unsupported nested scroll container detected". So the board itself does
  not scroll horizontally; only the columns (vertically) and the window
  scroll.
- Variant C has no library and no animation of the other cards. It draws
  a ghost and a drop line instead, which is enough to judge feel and
  correctness.

## Measured: bundle size (gzip)

Measured locally from `npm run build` with `node scripts/spike-sizes.ts`
(Vite 8.4.2, React 19.3.1, gzip level 9). "Page JS" is everything the page
loads, React included. "Over own" is the extra cost compared with
variant C.

| Page | Page JS gzip, KB | Over own, KB |
|---|---|---|
| C. own pointer events | 70.1 | 0.0 |
| A. `@dnd-kit` | 83.5 | 13.4 |
| B. `@hello-pangea/dnd` | 96.1 | 26.0 |

For reference, Vite's per-chunk gzip output (variant code + library, no
React): own 2.7 KB, dnd-kit 16.6 KB, pangea 29.7 KB.

## How to test (per device, per variant)

Before you start: open `/spikes/dnd.html` on the deployed site. Write down
the OS and browser versions. Press "Reset board" between checks if needed.

| # | Check | Pass when |
|---|---|---|
| 1 | Scroll | A quick swipe over cards scrolls the column and the page; the log shows no `start`. |
| 2 | Long-press start | Hold a card until it lifts, then drag: the card follows the finger and the page does not scroll under it. |
| 3 | Auto-scroll | Drag a card to the bottom edge of a column, then to the top edge: the column scrolls by itself. Also try the bottom edge of the screen when the page is taller than the screen. |
| 4 | Cross-column drop | Drop a card into another column between two chosen cards: the log shows `cross-column` with the expected position. |
| 5 | Reorder | Move a card inside one column: the log shows `reorder` with the expected position. |
| 6 | Cancel | Desktop: start a mouse drag, press Esc. Touch: drop outside the board. The board is unchanged; the log shows `cancel`. |
| 7 | Keyboard (desktop) | Tab to a card, press Space, then ↑↓ inside the column and ←→ to the next column, Space to drop. Esc cancels. |
| 8 | StrictMode | StrictMode only double-runs effects in development, so test it with `npm run dev` on the desktop (phones on the same network: `npm run dev -- --host`). Repeat checks 2–7: no console errors, normal log lines. Variant C logs `attached` → `detached` → `attached` at start. |
| 9 | iOS selection / callout | Long-press on iPhone: no blue text selection, no magnifier, no "Copy / Look Up" menu, no link preview. |

Mark each cell ✅ / ❌ / ⚠️ and add a short note (for example "auto-scroll
slow", "drag starts on scroll"). **Do not fill a cell without running the
check on that device.**

## Results: device matrix

Not tested on devices yet. Fill in after the owner device session (plan,
step 5).

### A. `@dnd-kit/core`

| Device / OS / browser | 1 Scroll | 2 Long-press | 3 Auto-scroll | 4 Cross-column | 5 Reorder | 6 Cancel | 7 Keyboard | 8 StrictMode | 9 iOS select |
|---|---|---|---|---|---|---|---|---|---|
| Windows, Chrome | | | | | | | | | n/a |
| Windows, Edge | | | | | | | | | n/a |
| Android, Chrome | | | | | | | n/a | | n/a |
| iPhone, Safari | | | | | | | n/a | | |

### B. `@hello-pangea/dnd`

| Device / OS / browser | 1 Scroll | 2 Long-press | 3 Auto-scroll | 4 Cross-column | 5 Reorder | 6 Cancel | 7 Keyboard | 8 StrictMode | 9 iOS select |
|---|---|---|---|---|---|---|---|---|---|
| Windows, Chrome | | | | | | | | | n/a |
| Windows, Edge | | | | | | | | | n/a |
| Android, Chrome | | | | | | | n/a | | n/a |
| iPhone, Safari | | | | | | | n/a | | |

### C. Own pointer events

| Device / OS / browser | 1 Scroll | 2 Long-press | 3 Auto-scroll | 4 Cross-column | 5 Reorder | 6 Cancel | 7 Keyboard | 8 StrictMode | 9 iOS select |
|---|---|---|---|---|---|---|---|---|---|
| Windows, Chrome | | | | | | | | | n/a |
| Windows, Edge | | | | | | | | | n/a |
| Android, Chrome | | | | | | | n/a | | n/a |
| iPhone, Safari | | | | | | | n/a | | |

## Decision

Pending device results. The decision record goes into
`docs/decisions/` (#8). Base it on the matrix above and the bundle sizes,
with numbers.

# Spike #7: browser API checks

Page: `/spikes/apis.html` (code `spikes/apis/main.ts`). It has its own
minimal manifest `/spikes/apis.webmanifest` with scope `/spikes/`, so it can
be installed separately from the app. There is no service worker: current
Chrome and Edge install a page with a manifest alone, and iOS adds any
page to the Home Screen.

The page shows the environment first: user agent, `display-mode`
(`browser` in a tab, `standalone` when installed), iOS
`navigator.standalone`, secure context and navigation type. Each check
then shows `PASS` / `FAIL` / `UNSUPPORTED` / `WAITING` with details.
"Copy results" copies a ready table row plus the full JSON.

| # | Check | Runs | What the page does |
|---|---|---|---|
| 1 | `storage.persist()` / `estimate()` | on load + button | Shows `persisted()` and usage/quota; "Request persist()" shows the browser's answer. |
| 2 | Web Locks incl. `steal` | on load + buttons | Self-test: holds a lock, steals it in the same page; the first holder must get `AbortError`. Two-page test: "Hold lock" in page 1, "Steal lock" in page 2 → page 1 shows "lost: stolen". |
| 3 | Wake Lock | button | Holds `screen` for 120 s, records whether the browser released it early, then asks whether the screen stayed on. |
| 4 | `CompressionStream('gzip')` | on load | Compresses about 480 KB of JSON (with Cyrillic text), decompresses it, compares bytes, checks the gzip header, and decompresses a fixture made by Node `zlib`. |
| 5 | IndexedDB survives app kill | on load + button | "Write marker" commits a record (`durability: 'strict'`). After kill and reopen, the page must show the marker from the previous session. |
| 6 | BroadcastChannel | on load + button | Self-test: two channels in one page. Cross-page: other open copies answer "Ping other pages" and appear in the list with their display mode. |

## How to test

Run everything twice per device: **(T)** in a browser tab and **(I)** as an
installed app. Before you start:

- Set the screen auto-lock to 30 s or 1 min (for the Wake Lock check).
- Install: Chrome/Edge desktop: install icon in the address bar. Android
  Chrome: menu → Add to Home screen / Install. iPhone Safari: Share → Add
  to Home Screen.

Steps:

1. Open the page. Wait 3 s. Checks 4 and 6 (self-test) and 2 (self-test)
   show their result.
2. Press "Request persist()" (check 1).
3. Check 2, two-page part: press "Hold lock". Open a second copy (another
   tab; or tab + installed app) and press "Steal lock" there. The first
   copy must show "lost: stolen by another page".
4. Check 6, cross-page part: with the second copy still open, press "Ping
   other pages". Both copies must list each other. Note: an iPhone Home
   Screen app and Safari have separate storage, so messages between them
   are not expected to arrive. Record what happens.
5. Check 3: press "Start", put the phone down, do not touch it for 2 min,
   then answer the question.
6. Check 5: press "Write marker", wait for "written". Kill the app (app
   switcher → swipe away; desktop: close the window or tab). Reopen it →
   the check must show the marker from the earlier session.
7. Press "Copy results" and paste the row into the table below (or send
   it to the team). Write the OS and browser versions.

**Do not fill a cell without running the check on that device.**

## Results

Not tested on devices yet. Fill in after the owner device session (plan,
step 5).

| Device / OS / browser | Mode | 1 persist / estimate | 2 Web Locks (self / steal across pages) | 3 Wake Lock 2 min | 4 gzip round trip | 5 IDB after kill | 6 BroadcastChannel (self / cross) |
|---|---|---|---|---|---|---|---|
| Windows, Chrome | T | | | | | | |
| Windows, Chrome | I | | | | | | |
| Windows, Edge | T | | | | | | |
| Windows, Edge | I | | | | | | |
| Android, Chrome | T | | | | | | |
| Android, Chrome | I | | | | | | |
| iPhone, Safari | T | | | | | | |
| iPhone, Home Screen | I | | | | | | |

## What the results decide

- 1: whether the Stage 1 local-only phone setup can rely on persistent
  storage (plan risk "Local-only Stage 1 on iPhone").
- 2: the single-active-tab guard (`hyperweek-active`, take over with
  `steal`) in #13.
- 3: whether the focus timer can keep the screen on, notably in installed
  iOS apps.
- 4: gzip of Drive files in #4 and Stage 3.
- 5: the "killing the app loses nothing" Stage 1 exit criterion.
- 6: whether other tabs can be told about changes. This is the fallback
  when Web Locks are missing.

Decision record: `docs/decisions/` (#8).

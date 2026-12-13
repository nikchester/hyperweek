# Hyperweek — plan

Approved by the owner on 2026-12-08. Work is tracked in the GitHub issues of this repository and on the [project board](https://github.com/users/nikchester/projects/2).

- #1 Stage 0: risk spikes (#2–#8)
- #9 Stage 1: core and Week page (#10–#14)
- #15 Stage 2: Planning, Kanban, views, timer (#16–#21)
- #22 Stage 3: sync and backups (#23–#29)
- #30 Stage 4: ADHD layer (#31–#36)
- #37 Stage 5: Pro screen and launch (#38–#42)

The app is served from `hyperweek.nikchester.ru` (GitHub Pages, built by Actions). This subdomain is temporary, for development. The address determines IndexedDB storage and the OAuth settings; the final address is chosen before launch.

Porting source: repository `nikchester/sp-week-planner`, tag `v0.14.0` (`49e7a58`). Line numbers below refer to `week-planner/index.html` at that tag.

## Owner decisions (not to be revisited without the owner)

| Question | Decision |
|---|---|
| Name | Hyperweek |
| Platform | PWA only: Windows, Android, iOS via install from the browser. No native code |
| Code | Open source, GPL-3.0 |
| Super Productivity | Fully standalone app, no import |
| Data | Files in the user's Google Drive `appDataFolder`, one per device |
| Google sign-in | Token-exchange function on Cloudflare Workers (free plan). "Tap once an hour" was rejected by the owner |
| Monetisation | Like Cashew: free, no ads, a Pro screen with a "Continue for free" button |
| Payment | Licence keys from a merchant of record, validated from the browser. No recurring costs |
| Pro unlocks | Week history and statistics, custom kanban lists, custom filters and sorts, themes and category colours |
| Languages | UI in RU and EN |
| Stack | React 19 + TypeScript strict + Vite 8 |

Do not copy Cashew code: its 6.x versions are closed source. Take ideas only.

## Stack

React 19, TypeScript strict, Vite 8, `vite-plugin-pwa` 2, `idb` 8, `fractional-indexing` 4, Vitest 5, fast-check 4, `fake-indexeddb` 6, Playwright. Dexie and zustand are not needed: state lives in memory and our own store exposes `subscribe/getSnapshot`.

The drag-and-drop library is chosen in Stage 0 (#5). Drag-and-drop code is hidden behind `src/app/dnd/`.

## Architecture

### Layers

One package. Lint rule: `core` imports nothing outside itself and does not call `Date.now()`; time comes in through `Ctx`. Enforced by `scripts/check-layers.ts` as part of `npm run lint`.

| Layer | May import |
|---|---|
| `src/core` | `src/core`, package `fractional-indexing` |
| `src/store` | `src/core` |
| `src/sync` | `src/core`, `src/store` |
| `src/platform` | `src/core` |
| `src/i18n` | nothing |
| `src/app` | everything in `src/` |
| `worker/`, `spikes/` | only themselves |

```
src/core/      dates hlc record merge order schema defaults selectors limits ritual prompts snapshot
               commands/{task,plan,kanban,limits,config,time,restore}   views/{fields,ops,match,sort,presets}
src/store/     idb store undo tabs export
src/sync/      engine codec transport backups   transports/{gdrive,memory}
src/platform/  auth/{provider,gis,redirect}   licence/{provider,polar,entitlements}   wakelock ics persist
src/i18n/      index en ru plural
src/app/       main App gate theme format   styles/{tokens,base}.css
               ui/{TaskCard,Menu,Sheet,Toast,LoadBar,NumInput}   dnd/
               features/{capture,planning,week,kanban,task,editors,now,ritual,sync,pro,settings}/
worker/        token-exchange function (Cloudflare Workers)
tests/         fixtures/demo.ts   property/{merge,order,sync-sim}.test.ts   e2e/*.spec.ts   screenshots.spec.ts
spikes/        auth.html dnd.html licence.html
```

### Data model

All data are records of one shape: `Rec { id, type, f: fields, s: an HLC stamp per field }`. HLC is a hybrid logical clock: a fixed-width string `ms36 + ctr36 + deviceId` whose string order equals causal order.

Record types: `task`, `time`, `cat`, `list`, `week` (`id` = week key), `view`, `prefs`.

`Task`: `title`, `notes`, `estimateMs`, `due`, `priority`, `doneAt`, `createdAt`, `weekKey` (`null` = pool), `categoryId`, `statusId`, `order`, `focusDay`.

Rules that merge correctness depends on:

- One field is one independent register. `isDone` is not stored; it is derived from `doneAt`. The "Done" status is derived as in the plugin's `statusOf` (1213–1217).
- Built-in records (`unsorted`, `todo`, `doing`, `done`, `prefs`) have fixed `id`s and a zero stamp. Otherwise the first sync creates duplicates.
- A reference to a deleted category or list reads as `unsorted` or `todo`. No cascading writes.
- `deleted` is an ordinary field: a trash with restore.
- Card order is a fractional-index string, ties broken by `id`. Renumbering a column, as `reorderKanban` (2109–2126) does, shuffles cards on merge.
- Each saved filter is a separate record, not a map inside settings.
- Migrations never write unstamped fields.
- The first version has no subtasks, recurrence, tags or projects.

### Changes and undo

A `core` command is a pure function `(db, args, ctx) → { changes, toast?, over? }`. `Store.dispatch` stamps the changes, computes the inverse change and writes to IndexedDB. Undo is a new change with new stamps; it skips fields changed by another device. The stack holds 20 steps; there is no redo.

Tabs: one active tab works under a Web Lock. A second tab shows "Work here".

### Sync

Device file: `dev-<deviceId>.json.gz` = `{fmt, minReader, device, hlc, seen, recs}`, compressed with `CompressionStream`. Drive requests go through `fetch` (CORS verified).

1. No network or no token — state `needsAuth`, stop.
2. Check the account. On a different account ask: merge, replace local data, or cancel.
3. List files. Delete extra copies of our own file.
4. Download other devices' files with a new revision. Skip a corrupt file and report it. Skip a file whose `minReader` is above ours and ask the user to update the app.
5. If a remote device's stamp runs more than 24 hours ahead, merge and show a warning. HLC is not used for dates.
6. Merge per field: the later stamp wins. Write the changes, the HLC state and revisions in one transaction.
7. If the local revision differs from the uploaded one, upload a snapshot of revision R and record `uploadedRev = R`.
8. Every 3 days upload `backup-<date>-<deviceId>.json.gz`; keep 14.

Cycle triggers: token obtained, 30 seconds after a change, returning to the tab, a button. Not on tab hide.

Failures: interrupted upload — retry with backoff; 401 — `needsAuth`; 404 for our own file — create it. Cloned profile (our file on Drive is newer than local) — take a new `deviceId`. Restore from backup — one batch of ordinary changes with new stamps.

Tombstone and forgotten-device cleanup is not in the first version; the `seen` field is reserved for it.

JSON file export and import work without Google.

### Google sign-in

Verified by requests on 2026-12-08: a "Web application" client cannot obtain or refresh a token without `client_secret`, even with PKCE. Google states that a web client refreshes a token only on a user gesture.

Decision:

- One "Web application" OAuth client, scope `drive.appdata`. The consent screen goes straight to "In production": in "Testing" tokens live 7 days.
- Sign-in: GIS `initCodeClient`, `access_type=offline`, `prompt=consent` on first sign-in.
- Function `worker/` with two actions, `exchange` and `refresh`. It only adds `client_secret`, accepts requests only from the app's address (`Origin`), stores nothing and does not log tokens.
- The refresh token is kept in the device's IndexedDB. Sign-out calls `/revoke` and erases it.
- Fallback when the function fails: redirect to Google with `prompt=none`.
- The client id comes from `VITE_GOOGLE_CLIENT_ID` so that a fork can use its own.
- Token acquisition is hidden behind `AuthProvider`.

To verify in #4: exchanging a code from the GIS popup (redirect URI `postmessage`), refresh on day 8, the fallback in an installed PWA on Android and iPhone.

Failure criterion: if no sign-in method works on iPhone, iOS gets only file export and import in the first version.

### Pro screen and payment

`gate(feature)` never blocks. Without Pro it shows the Pro screen: three options (month, year, lifetime), an "Enter key" field and a "Continue for free" button. The first time, the button becomes active after a 10-second pause. The screen appears by itself after the third completed week wizard, no more often than once every 14 days.

The provider sells a subscription or a one-off purchase and issues a licence key. The PWA validates the key with a request from the browser. The key is stored in the `prefs` record and reaches all devices through Drive. Validation happens on entry and weekly; on a network error the state does not change.

| Provider | Fee | Browser validation without a secret | Verdict |
|---|---|---|---|
| Polar | 5 % + 50 ¢ | yes, `POST api.polar.sh/v1/customer-portal/license-keys/validate` | Primary |
| Dodo Payments | from 4 % + 40 ¢ | yes, `POST live.dodopayments.com/licenses/validate` | Fallback |
| Gumroad | 10 % + 50 ¢ | yes | Expensive |
| Lemon Squeezy | — | — | Shutting down 2027-03-31, do not use |
| Paddle, Google Play | — | no | Needs our own server |

We write one `LicenceProvider` adapter. The adapter checks the product id in the response.

### ADHD layer

- Quick capture: one field with no required parameters, a manifest shortcut, Android "Share" target.
- Week wizard: state machine `core/ritual.ts` — close last week → sort the pool → fill the week within the limit → pick 1–3 main tasks. The state is synced.
- "Today" and "Now": a short list and a single-task screen with a timer and Wake Lock.
- Estimate calibration: ratio of time spent to estimate, per category.
- Rescheduling without blame and an offer to drop stale tasks.
- Reminders without a server: hints on open and an `.ics` file.
- Phone: tapping a card opens a bottom sheet "week, category, status". Drag-and-drop is for ordering only.

A PWA cannot deliver scheduled notifications while closed, a global hotkey or background sync. This is an accepted limitation.

## Porting from the plugin

| Source (`index.html`) | Destination | Note |
|---|---|---|
| `TEXT` 409–590, `t`, `nTasks` 593–607 | `src/i18n/` | Drop Super Productivity keys; plurals via `Intl.PluralRules` |
| Dates and weeks 610–671 | `core/dates.ts`, `app/format.ts` | `weekKind` takes the current week as an argument |
| Fields, operators, `evalCond`, `matchView`, `sortTasks` 684–878 | `core/views/` | Drop projects, tags, subtasks, trackers, `x:` fields (711–756). Add `priority`, `category`, `status`, `week` |
| `defaultCfg` … `catById` 882–1014 | `core/defaults.ts`, `core/selectors.ts` | |
| Selectors 1204–1234, limits 1239–1303 | `core/selectors.ts`, `core/limits.ts` | |
| Limit rules from `limitInput` 1666–1701, `allocOver` | `core/limits.ts` | Extract into pure functions |
| `PRESETS` … `poolTasks` 1308–1344 | `core/views/presets.ts` | Drop `issues` |
| `changeEntries` … `addNew` 1407–1498, `setDue`, `deleteTaskFully` 2219–2238 | `core/commands/` | The before/after limit comparison becomes `limits.newlyOver` |
| `dropOnKanban` 2097–2106 | `core/commands/kanban.ts` | Order via `order.between()` |
| Card, pages, menus, editors 1503–2806 | `src/app/ui`, `src/app/features/` | Rewrite as components |
| CSS 7–292 | `src/app/styles/` | `body.dark` becomes `[data-theme]` |
| `plugin.js` `countWeek` 293–305, hints 308–341 | `core/prompts.ts` | |
| `tests/fake-api.js` | `tests/fixtures/demo.ts` | Fixed "today" in 2026-W45 |
| Scenarios in `tests/smoke.test.js` | Vitest, Testing Library, Playwright | About 30 scenarios |

Do not port: the record codec 1029–1060, migrations 977–992, `load`/`scheduleLoad` 1132–1201, all `#in-progress` tag code (1178–1195, 1359–1404), waiting for the add-task row 2020–2078, polling of `nav` and `cur` 2808–2848, `el`/`render`/`bindEvents`, all `plugin.js` registrations.

The plugin is MIT-licensed: the repository carries a `NOTICE` file stating the origin.

## Stages and exit criteria

- **Stage 0 (#1).** Throwaway pages in `spikes/` on the final address. Exit: decision records in `docs/decisions/` with a per-device table (Windows Chrome and Edge, Android, iPhone).
- **Stage 1 (#9).** Local version. Merge is built right away: it defines the record shape. Exit: the owner plans a real week on phone and desktop; closing the app loses nothing. In Stage 1 each device keeps its own local data; sync arrives in Stage 3.
- **Stage 2 (#15).** Exit: the ported scenarios pass; RU and EN screenshots are generated automatically.
- **Stage 3 (#22).** Exit: three devices converge; "phone marked done, desktop moved the week" keeps both changes.
- **Stage 4 (#30).** Exit: the week wizard continues on another device from the same step.
- **Stage 5 (#37).** Exit: a test purchase enables Pro on a second device through sync; a refunded key disables Pro; a fork builds with its own client id.

Stage 0 and the Stage 1 core are independent tracks: neither waits for the other's results, except that Stage 1 tooling (#10) lands first.

## Verification

- `npm run lint`, `npm run typecheck` — layer boundaries and types.
- `npm test` — Vitest. Merge properties with fast-check: commutativity, associativity, idempotence. Simulation: N devices, random edits, random sync order, upload failures, skewed clocks — states are equal at the end.
- `npm run e2e` — Playwright at 1280 and 390 px with a mocked Drive.
- `npm run screenshots` — the plugin's screenshot set, RU and EN, light and dark themes.
- Manually on the owner's devices: PWA install, offline work, Google sign-in, touch drag-and-drop, three-device sync.

## Risks

| Risk | Mitigation |
|---|---|
| Google sign-in in a PWA on iPhone is unverified | #4, failure criterion above |
| The token-exchange function is an open relay | `Origin` restriction, no token logging |
| Hidden scope: creating and editing tasks, timer, trash are new code | Subtasks, recurrence, tags and projects are out of the first version |
| The browser may clear local data | `storage.persist()`, sync, file export |
| Payment provider unavailable to the owner | `LicenceProvider` interface, Dodo Payments as fallback |
| `@dnd-kit/core` and `@hello-pangea/dnd` have not been released for about two years | Comparison in #5, own pointer-events module as a third option |
| The Hyperweek trademark has not been checked | Check before public launch |

Not verified from primary sources: refresh without a secret on Dropbox, `prompt=none` behaviour in installed PWAs, automatic disabling of a Google secret after a leak on GitHub.

## Owner steps

The team prepares exact values and instructions; the owner performs the step.

1. DNS: `CNAME hyperweek → nikchester.github.io` (for #2). Done: the record resolves.
2. Google Cloud: the project and OAuth client are created under the owner's Google account (#3). See [docs/setup/google-cloud.md](setup/google-cloud.md).
3. Cloudflare: an account, and `client_secret` in the function's settings (#4). See [docs/setup/cloudflare.md](setup/cloudflare.md).
4. Testing the Stage 0 pages on the owner's phones, including iPhone (#4, #5, #7).
5. Before Stage 5: a Polar seller account, payouts check, prices (#38).

Steps on the owner's laptop are performed by Claude Code at the team's request.

# src/core

Pure domain logic: dates, HLC, records, merge, order, schema, selectors, limits, commands.

Imports only `src/core` and the `fractional-indexing` package. No clock, randomness or browser APIs (`Date.now()`, `new Date()`, `Math.random`, `crypto`, `window`, `indexedDB`, …): time, ids and the device id arrive through `Ctx`. Enforced by `scripts/check-layers.ts` (`npm run lint`).

# Hyperweek

Weekly planning for people with ADHD. A PWA: pool of tasks → whole weeks → hour limits → a kanban board for the week.

Status: early development.

## Development

```sh
npm install
npm run dev
```

Checks (run in CI on every pull request and on pushes to `dev` and `main`):

```sh
npm run lint       # oxlint + layer boundaries (scripts/check-layers.ts)
npm run typecheck  # tsc -b, strict
npm test           # Vitest
npm run build
```

Plan and architecture: [docs/plan.md](docs/plan.md).

## Licence

GPL-3.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

Hyperweek grew out of the MIT-licensed [Week Planner plugin](https://github.com/nikchester/sp-week-planner) for Super Productivity.

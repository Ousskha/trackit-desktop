# AGENTS.md

Trackit is a personal, fully offline POS / inventory app owned by its author. There is no external platform,
account, cloud service or AI service behind it.

## Stack
TanStack Start (React 19) + Vite 8, Tailwind, Dexie/IndexedDB (database `DistribDB`, all data stays in the browser).
`server/node.mjs` is a tiny Node server that serves `dist/client` and the SSR shell.

## Commands
- `npm install`, `npm run dev` (dev server), `npm run build`, `npm start` (serves the build; `PORT` optional).

## Rules
- `src/routeTree.gen.ts` is generated — never edit it.
- Changing a Dexie schema needs a new `this.version(n)` with an upgrade (see `src/lib/db.ts`).
- Shared live data (products, categories, settings) comes from `src/lib/live-store.ts` — use `useProducts()` / `useSettings()`
  instead of new `useLiveQuery(() => db.products.toArray())` calls (one subscription for the whole app).
- Queries on big tables must use an index and a date range (`where("date").between(...)`), never a full `toArray()` of sales,
  purchases, movements or expenses.
- Product photos are processed offline by `src/lib/product-image.ts` (+ `cutout-worker.js`, model in `public/ai/`).
- Fonts are self-hosted in `public/fonts` (no network needed).
- Printable documents (ticket 80/55 mm, A5, A4) live in `src/lib/invoice.ts`.

# Catalogue PDF (Trackit Client only)

Files: `src/lib/catalogue/{model,render,pdf}.ts`, `src/pages/CataloguePdf.tsx`, `src/locales/catalogue-pdf.ts`,
`src/routes/_app/catalogue-pdf.jsx`. Touched: `AppLayout.tsx` (nav entry), `i18n.ts` (label), `doc-pdf.ts` (3 helpers exported, no behaviour change).
Not touched: Master, licensing, sales/purchases/stock/products/customers, DB schema.

- Price = last purchase price (else first) + normal margin (same as Sales). Cost, margin and stock never reach the output.
- Order: Consommables → Emballage → others A-Z → uncategorised. Applies to any selection.
- Category names are matched by keyword (consommable, sauce, fromage, استهلاك, emballage, تغليف …) – see `categoryPriority`.
- A4 pages with fixed mm geometry: preview = print = PDF. PDF is rasterised at 3x (~290 dpi), one page at a time.
- Test: `npm run dev` then `npm run test:e2e:catalogue` (needs Playwright + poppler).

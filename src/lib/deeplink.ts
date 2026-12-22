import { db, type ActivityEntry } from "./db";

/**
 * Deep links: every clickable thing in the app (dashboard log, activity log…) opens the
 * exact record it is about, not just the page that contains it.
 *
 *   /history?tab=sales&open=sale-12        sale invoice 12, opened
 *   /history?tab=purchases&open=g1710000   purchase invoice (group key), opened
 *   /debts?tab=customers&open=pay-7        the invoice a payment belongs to, with its receipts
 *   /customers?open=5  /suppliers?open=3   the contact's profile
 *   /products?open=9                       the product, in its edit window
 *   /expenses?open=4                       the expense, in its edit window
 */
export const links = {
  sale: (id: number) => `/history?tab=sales&open=sale-${id}`,
  purchase: (groupKey: string) => `/history?tab=purchases&open=${groupKey}`,
  payment: (id: number, kind: "customer" | "supplier") => `/debts?tab=${kind === "customer" ? "customers" : "suppliers"}&open=pay-${id}`,
  customer: (id: number) => `/customers?open=${id}`,
  supplier: (id: number) => `/suppliers?open=${id}`,
  product: (id: number) => `/products?open=${id}`,
  expense: (id: number) => `/expenses?open=${id}`,
  loan: () => `/debts?tab=loans`,
  stockDoc: (number: string) => `/stock?tab=documents&open=${encodeURIComponent(number)}`,
};

/** Group key of a purchase invoice, identical to the one the History page builds. */
export const purchaseGroupKey = (p: { groupId?: number; id?: number }) => (p.groupId ? `g${p.groupId}` : `s${p.id}`);

const norm = (s: string) => (s || "").trim().toLowerCase();

/**
 * Where an activity entry should lead. Entries written by this version carry an exact
 * reference; older entries are resolved from their text (invoice number, name…).
 * Returns null when the entry is not about a record (login, backup…), and the section
 * page when the record no longer exists.
 */
export async function resolveActivityHref(e: ActivityEntry): Promise<string | null> {
  const d = e.details || "";
  if (e.refType && e.refId !== undefined) {
    switch (e.refType) {
      case "sale": return links.sale(Number(e.refId));
      case "purchase": return links.purchase(String(e.refId));
      case "payment": {
        const pay = await db.payments.get(Number(e.refId));
        return pay ? links.payment(pay.id!, pay.type) : "/debts";
      }
      case "customer": return links.customer(Number(e.refId));
      case "supplier": return links.supplier(Number(e.refId));
      case "product": return links.product(Number(e.refId));
      case "expense": return links.expense(Number(e.refId));
      case "loan": return links.loan();
      case "stockdoc": return links.stockDoc(String(e.refId));
    }
  }
  const inv = d.match(/\b([SPR]-\d{3,})\b/)?.[1];
  switch (e.action) {
    case "sale_create":
    case "sale_edit":
    case "sale_delete": {
      if (!inv) return "/history";
      const sale = await db.sales.where("invoiceNumber").equals(inv).first();
      return sale ? links.sale(sale.id!) : "/history";
    }
    case "purchase_create":
    case "purchase_edit":
    case "purchase_delete": {
      if (!inv) return "/history?tab=purchases";
      const row = await db.purchases.where("invoiceNumber").equals(inv).first();
      return row ? links.purchase(purchaseGroupKey(row)) : "/history?tab=purchases";
    }
    case "debt_payment": {
      const pay = inv ? await db.payments.where("invoiceNumber").equals(inv).first() : undefined;
      return pay ? links.payment(pay.id!, pay.type) : "/debts";
    }
    case "contact_add":
    case "contact_edit": {
      const m = d.match(/^(customer|supplier):\s*(.+)$/);
      if (!m) return "/customers";
      const name = norm(m[2]);
      const table = m[1] === "customer" ? db.customers : db.suppliers;
      const c = (await table.toArray()).find((x) => norm(x.name) === name);
      const base = m[1] === "customer" ? "/customers" : "/suppliers";
      return c ? `${base}?open=${c.id}` : base;
    }
    case "product_add":
    case "product_edit": {
      const name = norm(d);
      const p = (await db.products.toArray()).find((x) => norm(x.name) === name);
      return p ? links.product(p.id!) : "/products";
    }
    case "expense_create":
    case "expense_edit": {
      const desc = norm(d.split(" — ")[0]);
      const rows = (await db.expenses.toArray()).filter((x) => norm(x.description) === desc);
      const best = rows.sort((a, b) => Math.abs(a.date - e.date) - Math.abs(b.date - e.date))[0];
      return best ? links.expense(best.id!) : "/expenses";
    }
    case "loan_create":
    case "loan_edit":
    case "loan_repayment":
      return links.loan();
    case "stock_in":
    case "stock_operation":
    case "stock_adjust": {
      const doc = d.match(/\b(SD-\d{3,})\b/)?.[1];
      if (doc) return links.stockDoc(doc);
      return inv ? `/stock?tab=movements&q=${encodeURIComponent(inv)}` : "/stock?tab=movements";
    }
    case "user_add":
    case "user_edit":
      return "/users";
    default:
      return null;
  }
}

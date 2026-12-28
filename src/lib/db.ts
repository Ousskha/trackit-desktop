import Dexie, { type Table } from "dexie";

export interface Product {
  id?: number;
  name: string;
  image?: string;
  unit?: string;
  category?: string;
  barcode?: string;
  stock: number;
  createdAt: number;
  marginNormal: number;
  marginWholesale: number;
  marginSpecial: number;
  /** Per-product low-stock alert threshold (falls back to settings.lowStockThreshold). */
  minStock?: number;
  firstPurchasePrice?: number;
  lastPurchasePrice?: number;

}

export interface Category {
  id?: number;
  name: string;
  image?: string;
  createdAt: number;
}

export interface PurchaseBatch {
  id?: number;
  productId: number;
  supplierId?: number;
  quantity: number;
  unitPrice: number;
  total: number;
  paid: number;
  date: number;
  note?: string;
  groupId?: number;
  invoiceNumber?: string;
  /** Cached remaining balance (total - paid). */
  remaining?: number;
  /** This row's share of the invoice discount (row total is already net of it). */
  discount?: number;
  /** How the supplier was paid: cash, cheque, or bank transfer. */
  paymentMethod?: PaymentMethod;
  /** Set when the invoice was cancelled. */
  voided?: VoidInfo;
}

/** Cancellation record of an invoice. The invoice row stays (traceability) but all its amounts/quantities are zeroed. */
export interface VoidInfo {
  at: number;
  byId?: number;
  byName?: string;
  reason: string;
  /** Amounts exactly as they were before cancellation. */
  original: Record<string, any>;
}

export type PaymentMethod = "cash" | "cheque" | "transfer";

export interface Sale {
  id?: number;
  customerId?: number;
  customerName?: string;
  date: number;
  items: SaleItem[];
  total: number;
  paid: number;
  profit: number;
  note?: string;
  invoiceNumber?: string;
  /** Name of the user who made the sale (shown on the ticket). */
  sellerName?: string;
  /** Cached remaining balance (total - paid). Indexed for fast unpaid queries. */
  remaining?: number;
  /** Sum of the lines before the invoice discount. `total` is always the amount actually due. */
  subtotal?: number;
  /** Invoice discount (amount). total = subtotal - discount; profit is already net of it. */
  discount?: number;
  /** How the customer paid: cash, cheque, or bank transfer. */
  paymentMethod?: PaymentMethod;
  /** Set when the invoice was cancelled. */
  voided?: VoidInfo;
}

export interface SaleItem {
  productId: number;
  productName: string;
  quantity: number;
  unitPurchasePrice: number;
  priceType: "normal" | "wholesale" | "special" | "manual";
  priceBasis: "first" | "last" | "manual";
  margin: number;
  unitSellPrice: number;
  lineTotal: number;
  lineProfit: number;
}

export interface Customer {
  id?: number;
  name: string;
  phone?: string;
  note?: string;
  image?: string;
  /** Persistent selling tier; an individual sale can still override it. */
  defaultPriceType?: "normal" | "wholesale" | "special";
  createdAt: number;
}
export interface Supplier { id?: number; name: string; phone?: string; note?: string; image?: string; createdAt: number; }

export interface Payment {
  id?: number;
  type: "customer" | "supplier";
  refType: "sale" | "purchase";
  refId: number;
  amount: number;
  date: number;
  note?: string;
  /** Sequential receipt number, e.g. R-000001 */
  invoiceNumber?: string;
  /** Invoice number of the sale/purchase this payment settles. */
  refInvoiceNumber?: string;
  /** Customer / supplier name at payment time. */
  partyName?: string;
  /** Total of the referenced document. */
  refTotal?: number;
  /** Remaining balance of the referenced document before this payment. */
  balanceBefore?: number;
  /** Remaining balance after this payment. */
  balanceAfter?: number;
  /** How the debt was settled: cash, cheque, or bank transfer. */
  paymentMethod?: PaymentMethod;
  /** "return_credit" = a return applied against the debt (no cash moved). Default: a real payment. */
  kind?: "payment" | "return_credit" | "void_refund";
  /** Stock document that produced this credit (e.g. SD-000001). */
  docNumber?: string;
}


/**
 * Borrowed money (a loan received). It is a liability: recording it never
 * increases revenue or profit, and repaying it is not an operating expense.
 */
export interface Loan {
  id?: number;
  /** Who lent the money. */
  lender: string;
  /** Principal borrowed. */
  amount: number;
  /** Cached total repaid. */
  paid: number;
  /** Cached outstanding balance (amount - paid). */
  remaining?: number;
  date: number;
  dueDate?: number;
  note?: string;
  paymentMethod?: PaymentMethod;
  /** Sequential loan number, e.g. L-000001 */
  reference?: string;
}

/** A single repayment against a loan. Principal only — not an expense. */
export interface LoanRepayment {
  id?: number;
  loanId: number;
  amount: number;
  date: number;
  note?: string;
  paymentMethod?: PaymentMethod;
  /** Sequential repayment number, e.g. LR-000001 */
  reference?: string;
}

export type ExpenseType = "fixed" | "variable" | "custom";
export type Recurrence = "one-time" | "weekly" | "monthly" | "yearly";

export interface Expense {
  id?: number;
  description: string;
  amount: number;
  category: string;
  date: number;
  note?: string;
  paymentMethod?: PaymentMethod;
  expenseType?: ExpenseType;
  recurrence?: Recurrence;
}

export interface AppUser {
  id?: number;
  name: string;
  pin?: string;
  role: "admin" | "user";
  active?: boolean;
  permissions?: string[];
  createdAt: number;
}

export type MovementType =
  | "stock_in"
  | "stock_out"
  | "sale"
  | "purchase"
  | "customer_return"
  | "supplier_return"
  | "damaged"
  | "expired"
  | "lost"
  | "adjustment"
  | "inventory";

/**
 * Immutable stock ledger entry. Every stock change in the app writes one row,
 * carrying the balance before and after so a product's history can be rebuilt.
 */
export interface StockMovement {
  id?: number;
  productId: number;
  productName: string;
  type: MovementType;
  /** Always positive — direction comes from the movement type. */
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  unitCost?: number;
  date: number;
  refType?: "sale" | "purchase" | "stock";
  refId?: number;
  /** Invoice / receipt / reference number shown in the ledger. */
  reference?: string;
  partyName?: string;
  userId?: number;
  userName?: string;
  note?: string;
  /** Stock document (StockDoc) this movement belongs to. */
  docId?: number;
  docNumber?: string;
}

/** One product line of a stock document. */
export interface StockDocItem {
  productId: number;
  productName: string;
  unit?: string;
  quantity: number;
  /** Unit value (selling price for customer returns, cost for supplier returns / losses). */
  unitValue: number;
  lineTotal: number;
  /** Customer returns: was the item put back on sale? */
  condition?: "resalable" | "damaged";
  stockBefore: number;
  stockAfter: number;
}

export type StockDocKind =
  | "purchase"
  | "customer_return"
  | "supplier_return"
  | "damaged"
  | "expired"
  | "lost"
  | "adjustment"
  | "inventory"
  | "manual_in"
  | "manual_out"
  | "exchange";

/**
 * Permanent document of a stock operation. Never edited after creation:
 * corrections are new documents that reference the old one.
 */
export interface StockDoc {
  id?: number;
  /** Sequential, e.g. SD-000001. Unique. */
  number: string;
  kind: StockDocKind;
  date: number;
  createdAt: number;
  /** Idempotency key: a second submission with the same key is rejected. Unique. */
  requestId?: string;
  items: StockDocItem[];
  reason?: string;
  note?: string;
  partyType?: "customer" | "supplier";
  partyId?: number;
  partyName?: string;
  /** Original sale / purchase invoice this document relates to. */
  refType?: "sale" | "purchase";
  refId?: number;
  refNumber?: string;
  /** Financial value of the document. */
  total: number;
  /** Part of `total` credited against the party's open invoice. */
  appliedToDebt?: number;
  /** Part of `total` owed back in cash (customer) / expected from supplier. */
  cashSettlement?: number;
  /** Replaced document, when this one corrects an earlier one. */
  correctsDocId?: number;
  userId?: number;
  userName?: string;
}

export type ActivityRefType = "sale" | "purchase" | "payment" | "customer" | "supplier" | "product" | "expense" | "loan" | "stockdoc";

export interface ActivityEntry {
  id?: number;
  action: string;
  details?: string;
  /** The exact record this entry is about — lets the log open it directly. */
  refType?: ActivityRefType;
  refId?: number | string;
  userId?: number;
  userName?: string;
  date: number;
}

/** A saved report builder configuration (dates are stored as a preset or as the typed custom range). */
export interface SavedBusinessReport {
  id: string; name: string; kind: string; preset: string; from: string; to: string; mode: "summary" | "detailed"; sort: string;
  customer: string; supplier: string; product: string; category: string; method: string; status: string; direction: string; invoice: string; stock: string; photos: boolean;
}

export interface Settings {
  id?: number;
  /** Catalogue PDF: manual section/product order, custom sections, exclusions (see lib/catalogue/model). */
  catalogueLayout?: import("./catalogue/model").CatalogueLayout;
  /** Independent saved catalogues (each with its own layout/style/language). Non-indexed settings fields: no schema change. */
  catalogues?: import("./catalogue/store").SavedCatalogue[];
  activeCatalogueId?: string;
  /** Saved business-report configurations (non-indexed settings field: no schema change). */
  businessReports?: SavedBusinessReport[];
  /** Saved product-report configurations (non-indexed settings field: no schema change). */
  productReports?: import("./catalogue/product-report").SavedProductReport[];
  companyName: string;
  logo?: string;
  currency: string;
  phone?: string;
  address?: string;
  email?: string;
  ice?: string;
  footerNote?: string;
  /** @deprecated kept for backward compat — document type is now chosen per operation. */
  invoiceFormat?: "a4" | "thermal";
  /** Document / interface language. */
  language?: "ar" | "fr" | "en";
  lowStockThreshold?: number;
  soundAlerts?: boolean;
  /** Product tile size in the Sales/Purchases catalog: "big" | "medium" | "petit". */
  tileSize?: "big" | "medium" | "petit";
  /** Card size on the Catalog page (separate from Sales/Purchases). */
  catalogTile?: "big" | "medium" | "petit";
  saleSeq?: number;
  purchaseSeq?: number;
  paymentSeq?: number;
  loanSeq?: number;
  loanPaySeq?: number;
  stockDocSeq?: number;
}


class AppDB extends Dexie {
  products!: Table<Product, number>;
  categories!: Table<Category, number>;
  purchases!: Table<PurchaseBatch, number>;
  sales!: Table<Sale, number>;
  customers!: Table<Customer, number>;
  suppliers!: Table<Supplier, number>;
  payments!: Table<Payment, number>;
  users!: Table<AppUser, number>;
  expenses!: Table<Expense, number>;
  loans!: Table<Loan, number>;
  loanRepayments!: Table<LoanRepayment, number>;
  settings!: Table<Settings, number>;
  activity!: Table<ActivityEntry, number>;
  movements!: Table<StockMovement, number>;
  stockDocs!: Table<StockDoc, number>;

  constructor() {
    super("DistribDB");
    this.version(1).stores({
      products: "++id, name, createdAt",
      purchases: "++id, productId, supplierId, date",
      sales: "++id, customerId, date",
      customers: "++id, name",
      suppliers: "++id, name",
      payments: "++id, type, refType, refId, date",
      users: "++id, name",
      settings: "++id",
    });
    this.version(2)
      .stores({ products: "++id, name, category, barcode, createdAt" })
      .upgrade(async (tx) => {
        await tx.table("products").toCollection().modify((p: any) => {
          if (!p.category) p.category = "";
        });
      });
    this.version(3)
      .stores({ categories: "++id, &name, createdAt" })
      .upgrade(async (tx) => {
        const products = await tx.table("products").toArray();
        const byName = new Map<string, { name: string; image?: string; createdAt: number }>();
        products.forEach((p: Product) => {
          const name = (p.category || "").trim();
          if (!name || byName.has(name)) return;
          byName.set(name, { name, image: p.image, createdAt: Date.now() });
        });
        if (byName.size) await tx.table("categories").bulkAdd(Array.from(byName.values()));
      });
    this.version(4).stores({ purchases: "++id, productId, supplierId, date, groupId" });
    this.version(5)
      .stores({ activity: "++id, action, userId, date" })
      .upgrade(async (tx) => {
        await tx.table("users").toCollection().modify((u: any) => {
          if (u.active === undefined) u.active = true;
          if (!Array.isArray(u.permissions)) u.permissions = [];
        });
      });
    this.version(6).stores({ users: "++id, name, createdAt, role, active" });
    this.version(7).stores({
      sales: "++id, customerId, date, invoiceNumber",

      purchases: "++id, productId, supplierId, date, groupId, invoiceNumber",
    });
    this.version(8).stores({
      products: "++id, name, category, barcode, createdAt, stock",
    });
    this.version(9).stores({
      payments: "++id, type, refType, refId, date, invoiceNumber",
    });
    this.version(10)
      .stores({ customers: "++id, name, defaultPriceType" })
      .upgrade(async (tx) => {
        await tx.table("customers").toCollection().modify((customer: Customer) => {
          if (!customer.defaultPriceType) customer.defaultPriceType = "normal";
        });
      });
    this.version(11)
      .stores({
        sales: "++id, customerId, date, invoiceNumber, remaining",
        purchases: "++id, productId, supplierId, date, groupId, invoiceNumber, remaining",
      })
      .upgrade(async (tx) => {
        await tx.table("sales").toCollection().modify((s: Sale) => {
          if (s.remaining === undefined) s.remaining = s.total - s.paid;
        });
        await tx.table("purchases").toCollection().modify((p: PurchaseBatch) => {
          if (p.remaining === undefined) p.remaining = p.total - p.paid;
        });
      });
    this.version(12).stores({
      sales: "++id, customerId, date, invoiceNumber, remaining",
      purchases: "++id, productId, supplierId, date, groupId, invoiceNumber, remaining",
      payments: "++id, type, refType, refId, date, invoiceNumber",
    });
    this.version(13).stores({
      expenses: "++id, category, date",
    });
    this.version(14).stores({
      expenses: "++id, category, date, expenseType, recurrence",
    });
    this.version(15).stores({
      movements: "++id, productId, type, date, refId, reference",
    });
    this.version(16).stores({
      loans: "++id, lender, date, remaining",
      loanRepayments: "++id, loanId, date",
    });
    this.version(17).stores({
      products: "++id, name, category, barcode, createdAt, stock",
      sales: "++id, customerId, date, invoiceNumber, remaining",
      purchases: "++id, productId, supplierId, date, groupId, invoiceNumber, remaining",
    }).upgrade(async (tx) => {
      await tx.table("products").toCollection().modify((p: any) => {
        if (!p.size) p.size = "medium";
      });
    });
    // v18: permanent stock documents (additive — no existing row is changed).
    this.version(18).stores({
      stockDocs: "++id, &number, kind, date, refId, &requestId",
      movements: "++id, productId, type, date, refId, reference, docId",
    });
  }

}

/** Effective low-stock threshold for a product. */
export function lowStockLimit(
  product: { minStock?: number },
  settings?: { lowStockThreshold?: number } | null,
): number {
  if (typeof product.minStock === "number" && product.minStock >= 0) return product.minStock;
  return settings?.lowStockThreshold ?? 5;
}


export const db = new AppDB();

// Connection health. Without these, an upgrade that another window blocks, or a connection
// the engine closes under memory pressure, leaves every page loading forever until restart.
let reloading = false;
if (typeof window !== "undefined") {
  db.on("versionchange", () => {
    // another tab/window wants to upgrade: release the connection, then reload on the new schema
    reloading = true;
    db.close();
    setTimeout(() => location.reload(), 50);
  });
  db.on("blocked", () => console.warn("[db] upgrade blocked by another open window — close other Trackit windows"));
  db.on("close", () => {
    if (reloading) return;
    // unexpected close: reopen (Dexie keeps queued operations failing until open succeeds)
    let n = 0;
    const retry = () => db.open().catch((e) => { console.error("[db] reopen failed", e?.name, e?.message); if (++n < 6) setTimeout(retry, 500 * n); });
    setTimeout(retry, 100);
  });
}

export async function ensureSettings(): Promise<Settings> {
  const existing = await db.settings.toArray();
  if (existing.length) {
    const s = existing[0];
    const patch: Partial<Settings> = {};
    if (s.invoiceFormat === undefined) patch.invoiceFormat = "a4";
    if (s.language === undefined) patch.language = "ar";
    if (s.lowStockThreshold === undefined) patch.lowStockThreshold = 5;
    if (s.soundAlerts === undefined) patch.soundAlerts = true;
    if (s.tileSize === undefined) patch.tileSize = "medium";
    if (s.saleSeq === undefined) patch.saleSeq = 0;
    if (s.purchaseSeq === undefined) patch.purchaseSeq = 0;
    if (s.paymentSeq === undefined) patch.paymentSeq = 0;
    if (s.loanSeq === undefined) patch.loanSeq = 0;
    if (s.loanPaySeq === undefined) patch.loanPaySeq = 0;
    if (Object.keys(patch).length) {
      await db.settings.update(s.id!, patch);
      return (await db.settings.get(s.id!))!;
    }
    return s;
  }
  const id = await db.settings.add({
    companyName: "Trackit",
    currency: "د.م.",
    invoiceFormat: "a4",
    language: "ar",
    lowStockThreshold: 5,
    soundAlerts: true,
    tileSize: "medium",
    saleSeq: 0,
    purchaseSeq: 0,
    paymentSeq: 0,
    loanSeq: 0,
    loanPaySeq: 0,
  });
  return (await db.settings.get(id))!;
}

/** Atomically increments the settings sequence and returns the formatted number. */
export async function nextInvoiceNumber(kind: "sale" | "purchase" | "payment"): Promise<string> {
  const field = kind === "sale" ? "saleSeq" : kind === "purchase" ? "purchaseSeq" : "paymentSeq";
  const prefix = kind === "sale" ? "S" : kind === "purchase" ? "P" : "R";
  let next = 1;
  await db.transaction("rw", db.settings, async () => {
    const rows = await db.settings.toArray();
    const s = rows[0];
    if (!s?.id) return;
    next = ((s as any)[field] || 0) + 1;
    await db.settings.update(s.id, { [field]: next } as any);
  });
  return `${prefix}-${String(next).padStart(6, "0")}`;

}

export function todayRange(period: "day" | "week" | "month") {
  const end = Date.now();
  const d = new Date();
  if (period === "day") d.setHours(0, 0, 0, 0);
  else if (period === "week") {
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - 7);
  } else {
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - 30);
  }
  return { start: d.getTime(), end };
}

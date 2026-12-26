import { useLiveQuery } from "dexie-react-hooks";
import { useCategoryRows, useProducts, useSettings } from "@/lib/live-store";
import FilterChip from "@/components/ui/filter-chip";
import { useNavigate, useSearchParams } from "@/lib/router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { db, ensureSettings, lowStockLimit, type Product, type Sale, type SaleItem, type PaymentMethod } from "@/lib/db";
import { startOfDay, endOfDay, dateInputToRange, toDateInput, todayDateInput } from "@/lib/date-filters";
import { logActivity } from "@/lib/activity";
import { useDebounced } from "@/hooks/use-debounced";

import { fmtMoney, fmtDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ShoppingCart,
  Plus,
  FileText,
  X,
  Package,
  PackagePlus,
  Minus,
  Trash2,
  CheckCircle2,
  ArrowRight,
  History as HistoryIcon,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { printSaleDoc, saleDocPayload, saleWhatsAppText, type DocType } from "@/lib/invoice";
import { openPdfShare } from "@/lib/pdf-share";
import { beep } from "@/lib/sound";
import ContactDialog from "@/components/ContactDialog";
import ProductDialog from "@/components/ProductDialog";
import { movementActor, writeMovement } from "@/lib/stock";
import { Pencil as PencilIcon } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import SearchableSelect from "@/components/SearchableSelect";
import CatalogImage from "@/components/CatalogImage";
import NumberPadDialog from "@/components/NumberPadDialog";
import PriceEditorDialog from "@/components/pos/PriceEditorDialog";
import DocTypeToggle from "@/components/DocTypeToggle";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import Segmented from "@/components/ui/segmented";
import SearchBar from "@/components/SearchBar";
import TileSizeButton from "@/components/TileSizeButton";
import VirtualProductGrid from "@/components/pos/VirtualProductGrid";
import EmptyState from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import dict from "@/locales/sales";
import posDict from "@/locales/pos";



/* ============================================================
   POS — New sale screen
   ============================================================ */

type CartLine = {
  product: Product;
  quantity: number;
  priceType: "normal" | "wholesale" | "special" | "manual";
  priceBasis: "first" | "last" | "manual";
  manualPurchase?: number;
  manualSell?: number;
  /** Cost kept from an edited invoice so its profit stays exactly as recorded. */
  costOverride?: number;
};

type PriceTier = "normal" | "wholesale" | "special";

/** Order shown to the user: retail (installment), semi-wholesale, wholesale. */
const SALE_TIERS: { id: PriceTier; labelKey: string }[] = [
  { id: "normal", labelKey: "priceTypeInstallment" },
  { id: "special", labelKey: "priceTypeSemiWholesale" },
  { id: "wholesale", labelKey: "priceTypeWholesale" },
];

export function NewSale() {
  const nav = useNavigate();
  const { t, lang } = useT(dict);
  const [searchParams, setSearchParams] = useSearchParams();
  const products = useProducts();
  const customers = useLiveQuery(() => db.customers.toArray()) || [];
  const settings = useSettings();

  const [search, setSearch] = useState("");
  const categoryRows = useCategoryRows();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const debouncedSearch = useDebounced(search, 100);
  const [customerId, setCustomerId] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [paid, setPaid] = useState("");
  const [note, setNote] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [discountPct, setDiscountPct] = useState(false);
  const submitLock = useRef(false);
  const [defaultPriceType, setDefaultPriceType] = useState<PriceTier>("normal");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [docType, setDocType] = useState<DocType>("ticket");

  useEffect(() => {
    setPaymentMethod((localStorage.getItem("vf_payment_method") as PaymentMethod) || "cash");
    setDocType((localStorage.getItem("vf_doc_type") as DocType) || "ticket");
  }, []);
  const [paymentStatus, setPaymentStatus] = useState<"full" | "partial" | "credit">("full");
  const [docOpen, setDocOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const paidRef = useRef<HTMLInputElement>(null);
  const cartBodyRef = useRef<HTMLDivElement>(null);
  const [scrollToId, setScrollToId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Sale | null>(null);
  const [saleDate, setSaleDate] = useState(todayDateInput());
  const [saving, setSaving] = useState(false);
  const editLoadedRef = useRef(false);
  const skipAutoTierRef = useRef(false);
  const editId = Number(searchParams.get("edit") || 0);

  useEffect(() => {
    localStorage.setItem("vf_doc_type", docType);
  }, [docType]);

  useEffect(() => {
    localStorage.setItem("vf_payment_method", paymentMethod);
  }, [paymentMethod]);

  // Auto-scroll cart to the most recently added/modified product
  useEffect(() => {
    if (!cartBodyRef.current || scrollToId === null) return;
    const container = cartBodyRef.current;
    const el = container.querySelector(`[data-pid="${scrollToId}"]`) as HTMLElement;
    if (el) {
      const elTop = el.offsetTop;
      const elHeight = el.offsetHeight;
      const containerHeight = container.clientHeight;
      const scrollTarget = elTop - (containerHeight / 2) + (elHeight / 2);
      container.scrollTo({ top: Math.max(0, scrollTarget) });
    } else {
      container.scrollTo({ top: container.scrollHeight });
    }
  }, [scrollToId, lines]);

  /** Switching the tier reprices the whole cart at once (manual lines keep their price). */
  const applyPriceType = useCallback((tier: PriceTier) => {
    setDefaultPriceType(tier);
    setLines((current) =>
      current.map((line) => (line.priceType === "manual" ? line : { ...line, priceType: tier })),
    );
  }, []);

  useEffect(() => {
    if (!customerId) return;
    if (skipAutoTierRef.current) {
      skipAutoTierRef.current = false;
      return;
    }
    const tier = customers.find((customer) => customer.id === Number(customerId))?.defaultPriceType || "normal";
    applyPriceType(tier);
  }, [customerId, customers, applyPriceType]);

  /** ?edit=<id> loads that confirmed sale into the cart and switches to update mode. */
  useEffect(() => {
    if (!editId || editLoadedRef.current || !products.length) return;
    editLoadedRef.current = true;
    (async () => {
      const sale = await db.sales.get(editId);
      if (!sale || sale.voided) {
        toast.error(t("editNotFound"));
        return;
      }
      const byId = new Map(products.map((p) => [p.id!, p]));
      const nextLines: CartLine[] = [];
      sale.items.forEach((item) => {
        const product = byId.get(item.productId);
        if (!product) return;
        nextLines.push({
          product: { ...product, stock: product.stock + item.quantity },
          quantity: item.quantity,
          priceType: item.priceType,
          priceBasis: item.priceBasis,
          costOverride: item.unitPurchasePrice,
          manualPurchase: item.priceBasis === "manual" ? item.unitPurchasePrice : undefined,
          manualSell: item.priceType === "manual" ? item.unitSellPrice : undefined,
        });
      });
      skipAutoTierRef.current = true;
      setEditing(sale);
      setLines(nextLines);
      setCustomerId(sale.customerId ? String(sale.customerId) : "");
      setPaymentMethod(sale.paymentMethod || "cash");
      setNote(sale.note || "");
      setDiscountInput(sale.discount ? String(sale.discount) : "");
      setDiscountPct(false);
      setSaleDate(toDateInput(sale.date));
      const remaining = Math.max(0, sale.total - sale.paid);
      setPaymentStatus(remaining <= 0.001 ? "full" : sale.paid > 0.001 ? "partial" : "credit");
      setPaid(sale.paid ? String(sale.paid) : "");
    })();
  }, [editId, products, t]);

  // Leaving the edit URL (sidebar navigation) starts a clean sale.
  useEffect(() => {
    if (editId || !editLoadedRef.current) return;
    editLoadedRef.current = false;
    setEditing(null);
    setLines([]);
    setPaid("");
    setCustomerId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setSaleDate(todayDateInput());
  }, [editId]);

  const cancelEdit = () => {
    setEditing(null);
    editLoadedRef.current = false;
    setLines([]);
    setPaid("");
    setCustomerId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setSaleDate(todayDateInput());
    nav("/history");
  };

  // URL trigger: ?addProduct=<id>
  useEffect(() => {
    const pid = searchParams.get("addProduct");
    if (pid && products.length) {
      const p = products.find((x) => x.id === Number(pid));
      if (p) {
        addProduct(p);
        setSearchParams({}, { replace: true });
      }
    }
  }, [products, searchParams]);

  // Focus search + keyboard shortcuts. `submit` is read through a ref so the
  // listener is registered once but always calls the latest cart state.
  // NOTE: `submit` is declared further down, so the ref starts as a no-op and
  // is assigned right after `submit` is defined (reading it here would throw
  // "Cannot access 'submit' before initialization").
  const submitRef = useRef<(printAfter?: boolean) => void | Promise<void>>(() => {});
  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "F2") { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (e.key === "F4") { e.preventDefault(); setCustomerOpen(true); }
      else if (e.key === "F9") { e.preventDefault(); paidRef.current?.focus(); paidRef.current?.select(); }
      else if (e.key === "F10") { e.preventDefault(); submitRef.current(false); }
      else if (e.key === "Escape" && !typing) { setLines([]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    let list = products;
    if (activeCategory === "__none__") list = list.filter((p) => !(p.category || "").trim());
    else if (activeCategory && activeCategory !== "__all__") list = list.filter((p) => (p.category || "").trim() === activeCategory);
    if (term) list = list.filter((p) => p.name.toLowerCase().includes(term) || (p.barcode || "").includes(term));
    return list;
  }, [products, debouncedSearch, activeCategory]);

  // Categories = the Categories table + any category name used by a product (same as Purchases).
  const uncategorizedCount = useMemo(() => products.filter((p) => !(p.category || "").trim()).length, [products]);
  const categoryChips = useMemo(() => {
    const counts = new Map<string, number>();
    categoryRows.forEach((c) => { const n = c.name.trim(); if (n) counts.set(n, 0); });
    products.forEach((p) => { const n = (p.category || "").trim(); if (n) counts.set(n, (counts.get(n) || 0) + 1); });
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [products, categoryRows]);

  const cartQuantityByProduct = useMemo(() => {
    const quantities = new Map<number, number>();
    lines.forEach((line) => {
      if (line.product.id !== undefined) quantities.set(line.product.id, line.quantity);
    });
    return quantities;
  }, [lines]);

  const addProduct = useCallback((p: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product.id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        const available = next[idx].product.stock;
        if (next[idx].quantity + 1 > available) {
          toast.error(t("stockInsufficientError", { stock: available }));
          beep("error");
          return prev;
        }
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      if (p.stock <= 0) {
        toast.error(t("stockOutError", { name: p.name }));
        beep("error");
        return prev;
      }
      return [
        ...prev,
        { product: p, quantity: 1, priceType: defaultPriceType, priceBasis: "last" },
      ];
    });
    const threshold = lowStockLimit(p, settings);
    if (p.stock <= threshold && settings?.soundAlerts !== false) {
      beep("warn");
    }
    setScrollToId(p.id!);
  }, [defaultPriceType, settings, t]);

  const updateLine = useCallback((idx: number, patch: Partial<CartLine>) =>
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l))), []);

  const removeLine = useCallback((idx: number) =>
    setLines((prev) => prev.filter((_, i) => i !== idx)), []);

  /** Immediate stock limit — blocks the change the moment it exceeds stock. */
  const changeQty = useCallback((idx: number, quantity: number) => {
    setLines((prev) => {
      const line = prev[idx];
      if (!line) return prev;
      const stock = line.product.stock;
      if (quantity > stock) {
        toast.error(t("stockLimitError", { stock, unit: line.product.unit || "" }));
        beep("error");
        return prev;
      }
      return prev.map((l, i) => (i === idx ? { ...l, quantity: Math.max(0.001, quantity) } : l));
    });
  }, [t]);

  const computed = useMemo(() => {
    return lines.map((l) => {
      const purchaseBase =
        l.costOverride !== undefined
          ? l.costOverride
          : l.priceBasis === "manual"
          ? l.manualPurchase || 0
          : l.priceBasis === "first"
          ? l.product.firstPurchasePrice || 0
          : l.product.lastPurchasePrice || 0;
      let margin = 0;
      let unitSell = 0;
      if (l.priceType === "manual") {
        unitSell = l.manualSell ?? purchaseBase + l.product.marginNormal;
        margin = unitSell - purchaseBase;
      } else {
        margin =
          l.priceType === "normal"
            ? l.product.marginNormal
            : l.priceType === "wholesale"
            ? l.product.marginWholesale
            : l.product.marginSpecial;
        unitSell = purchaseBase + margin;
      }
      const lineTotal = unitSell * l.quantity;
      const lineProfit = margin * l.quantity;
      return { ...l, purchaseBase, margin, unitSell, lineTotal, lineProfit };
    });
  }, [lines]);

  const subtotal = computed.reduce((a, c) => a + c.lineTotal, 0);
  const rawDiscount = Math.max(0, parseFloat(discountInput) || 0);
  const discount = Math.round(Math.min(subtotal, discountPct ? (subtotal * Math.min(100, rawDiscount)) / 100 : rawDiscount) * 100) / 100;
  const total = Math.round((subtotal - discount) * 100) / 100;
  /** Profit is net of the invoice discount. */
  const profit = computed.reduce((a, c) => a + c.lineProfit, 0) - discount;
  const itemsCount = computed.reduce((a, c) => a + c.quantity, 0);

  /** Updates the confirmed sale being edited. */
  const saveEdit = async (printAfter: boolean) => {
    if (!editing?.id || saving) return;
    if (computed.length === 0) {
      toast.error(t("addProductError"));
      return;
    }
    for (const c of computed) {
      if (c.quantity <= 0) {
        toast.error(t("invalidQtyError", { name: c.product.name }));
        return;
      }
      if (c.quantity > c.product.stock) {
        toast.error(t("insufficientStockError", { name: c.product.name }));
        return;
      }
    }

    const items: SaleItem[] = computed.map((c) => ({
      productId: c.product.id!,
      productName: c.product.name,
      quantity: c.quantity,
      unitPurchasePrice: c.purchaseBase,
      priceType: c.priceType,
      priceBasis: c.priceBasis,
      margin: c.margin,
      unitSellPrice: c.unitSell,
      lineTotal: c.lineTotal,
      lineProfit: c.lineProfit,
    }));
    const finalPaid =
      paymentStatus === "full"
        ? total
        : paymentStatus === "credit"
        ? 0
        : Math.min(total, Math.max(0, parseFloat(paid) || 0));
    if (!customerId && total - finalPaid > 0.001) {
      toast.error(t("customerRequiredDebt"));
      return;
    }
    const dateTs = saleDate ? new Date(`${saleDate}T12:00:00`).getTime() : editing.date;
    const custId = customerId ? Number(customerId) : undefined;
    const custName = customers.find((c) => c.id === custId)?.name;
    const actor = await movementActor();

    setSaving(true);
    try {
      await db.transaction("rw", [db.sales, db.products, db.movements], async () => {
        const oldQty = new Map<number, number>();
        editing.items.forEach((i) => oldQty.set(i.productId, (oldQty.get(i.productId) || 0) + i.quantity));
        const newQty = new Map<number, number>();
        items.forEach((i) => newQty.set(i.productId, (newQty.get(i.productId) || 0) + i.quantity));

        for (const pid of new Set([...oldQty.keys(), ...newQty.keys()])) {
          const delta = (oldQty.get(pid) || 0) - (newQty.get(pid) || 0);
          if (Math.abs(delta) < 1e-9) continue;
          const p = await db.products.get(pid);
          if (!p) throw new Error(`Product not found: ${pid}`);
          await writeMovement({
            ...actor,
            product: p,
            type: "adjustment",
            delta,
            date: dateTs,
            refType: "sale",
            refId: editing.id!,
            reference: editing.invoiceNumber,
            note: "invoice edit",
          });
        }

        await db.sales.update(editing.id!, {
          date: dateTs,
          customerId: custId,
          customerName: custName || editing.customerName,
          items,
          total,
          subtotal: discount > 0 ? subtotal : undefined,
          discount: discount > 0 ? discount : undefined,
          paid: finalPaid,
          profit,
          note: note.trim() || undefined,
          remaining: Math.max(0, total - finalPaid),
          paymentMethod,
        });
      });
    } catch (err: any) {
      setSaving(false);
      toast.error(err.message || t("addProductError"));
      return;
    }
    setSaving(false);

    const label = editing.invoiceNumber || `#${editing.id}`;
    const before = editing.items.map((i) => `${i.productName}×${i.quantity}@${i.unitSellPrice}`).join(", ");
    const after = items.map((i) => `${i.productName}×${i.quantity}@${i.unitSellPrice}`).join(", ");
    await logActivity(
      "sale_edit",
      `${label} | was: ${before} | now: ${after} | total ${editing.total} → ${total} | paid ${editing.paid} → ${finalPaid}`,
    );
    toast.success(t("saleUpdated", { invoiceNumber: label }));

    if (printAfter) {
      const sale = await db.sales.get(editing.id!);
      const s = await ensureSettings();
      if (sale) printSaleDoc(sale, s, docType);
    }

    setEditing(null);
    editLoadedRef.current = false;
    setLines([]);
    setPaid("");
    setCustomerId("");
    setNote("");
    setPaymentStatus("full");
    setSaleDate(todayDateInput());
    nav("/history");
  };

  const submit = async (printAfter = false) => {
    if (editing) {
      await saveEdit(printAfter);
      return;
    }
    if (submitLock.current) return;
    submitLock.current = true;
    try {
      await submitNew(printAfter);
    } finally {
      submitLock.current = false;
    }
  };

  const submitNew = async (printAfter: boolean) => {
    const saleDateInput = saleDate;
    if (!customerId && total - (paymentStatus === "full" ? total : paymentStatus === "credit" ? 0 : Math.min(total, Math.max(0, parseFloat(paid) || 0))) > 0.001) {
      toast.error(t("customerRequiredDebt"));
      return;
    }
    if (rawDiscount > 0 && !discountPct && rawDiscount > subtotal + 0.001) {
      toast.error(t("discountTooBig"));
      return;
    }
    if (lines.length === 0) {
      toast.error(t("addProductError"));
      return;
    }
    for (const c of computed) {
      if (c.quantity <= 0) {
        toast.error(t("invalidQtyError", { name: c.product.name }));
        return;
      }
      if (c.quantity > c.product.stock) {
        toast.error(t("insufficientStockError", { name: c.product.name }));
        return;
      }
    }
    const items: SaleItem[] = computed.map((c) => ({
      productId: c.product.id!,
      productName: c.product.name,
      quantity: c.quantity,
      unitPurchasePrice: c.purchaseBase,
      priceType: c.priceType,
      priceBasis: c.priceBasis,
      margin: c.margin,
      unitSellPrice: c.unitSell,
      lineTotal: c.lineTotal,
      lineProfit: c.lineProfit,
    }));

    const finalPaid =
      paymentStatus === "full"
        ? total
        : paymentStatus === "credit"
        ? 0
        : Math.min(total, Math.max(0, parseFloat(paid) || 0));

    const actor = await movementActor();
    const saleTs = !saleDateInput || saleDateInput === todayDateInput() ? Date.now() : new Date(`${saleDateInput}T12:00:00`).getTime();

    let invoiceNumber = "";
    let saleId = 0;
    try {
      saleId = await db.transaction("rw", [db.sales, db.products, db.settings, db.customers, db.movements], async () => {
        const rows = await db.settings.toArray();
        const s = rows[0];
        if (!s?.id) throw new Error("Settings not initialized");
        const next = (s.saleSeq || 0) + 1;
        await db.settings.update(s.id, { saleSeq: next });
        invoiceNumber = `S-${String(next).padStart(6, "0")}`;

        const custId = customerId ? Number(customerId) : undefined;
        const custName = customers.find((c) => c.id === custId)?.name;

        const id = await db.sales.add({
          customerId: custId,
          customerName: custName,
          date: saleTs,
          items,
          total,
          subtotal: discount > 0 ? subtotal : undefined,
          discount: discount > 0 ? discount : undefined,
          paid: finalPaid,
          profit,
          note: note.trim() || undefined,
          invoiceNumber,
          sellerName: actor.userName,
          remaining: Math.max(0, total - finalPaid),
          paymentMethod,
        });

        for (const c of computed) {
          const p = await db.products.get(c.product.id!);
          if (!p) throw new Error(`Product not found: ${c.product.name}`);
          if (p.stock - c.quantity < 0) throw new Error(`Insufficient stock for ${c.product.name}`);
          await writeMovement({
            ...actor,
            product: p,
            type: "sale",
            quantity: c.quantity,
            unitCost: c.purchaseBase,
            date: saleTs,
            refType: "sale",
            refId: id,
            reference: invoiceNumber,
            partyName: custName,
          });
        }

        return id;
      });
    } catch (err: any) {
      toast.error(err.message || t("addProductError"));
      return;
    }

    toast.success(t("saleRecorded", { invoiceNumber }));
    beep("success");
    await logActivity("sale_create", `${invoiceNumber} — ${total.toFixed(2)}`, { type: "sale", id: saleId });

    if (printAfter) {
      const sale = await db.sales.get(saleId);
      const s = await ensureSettings();
      if (sale) printSaleDoc(sale, s, docType);
    }

    setLines([]);
    setPaid("");
    setCustomerId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setSearch("");
    setSaleDate(todayDateInput());
  };

  // Keep the F10 shortcut pointing at the latest `submit` (see submitRef above).
  submitRef.current = submit;

  /* ----- UI ----- */
  const methods: { v: PaymentMethod; label: string }[] = [
    { v: "cash", label: t("cash") },
    { v: "cheque", label: t("cheque") },
    { v: "transfer", label: t("transfer") },
  ];

  const effectivePaid =
      paymentStatus === "full"
        ? total
        : paymentStatus === "credit"
        ? 0
        : Math.min(total, Math.max(0, parseFloat(paid) || 0));

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex flex-col lg:grid lg:grid-cols-[1fr_420px] lg:grid-rows-[minmax(0,1fr)] flex-1 min-h-0">
        {/* LEFT: products */}
        <div className="flex-1 min-h-0 overflow-y-auto min-w-0">
          <div className="p-4 sm:p-5 lg:p-6 space-y-3">
            <div className="space-y-4">
              <PageHeader
                title={t("title")}
                subtitle={t("posSubtitle")}
                action={
                  <Button variant="hero" size="lg" onClick={() => setProductOpen(true)}>
                    <PackagePlus className="w-4 h-4" /> {t("addProduct")}
                  </Button>
                }
              />

              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
              <SearchBar
                value={search}
                onChange={setSearch}
                inputRef={searchRef}
                placeholder={t("searchProductPlaceholder")}
              />
                </div>
                <TileSizeButton field="tileSize" />
              </div>
              {(categoryChips.length > 0 || uncategorizedCount > 0) && (
                <div data-testid="category-chips" className="flex flex-wrap gap-1.5 max-h-[7.5rem] overflow-y-auto overflow-x-hidden pb-1 mt-2">
                  <FilterChip active={!activeCategory || activeCategory === "__all__"} onClick={() => setActiveCategory("__all__")}>
                    {t("allProductsCategory")} · {products.length}
                  </FilterChip>
                  {categoryChips.map(([name, count]) => (
                    <FilterChip key={name} active={activeCategory === name} onClick={() => setActiveCategory(name)}>
                      {name} · {count}
                    </FilterChip>
                  ))}
                  {uncategorizedCount > 0 && (
                    <FilterChip active={activeCategory === "__none__"} onClick={() => setActiveCategory("__none__")}>
                      {t("uncategorizedChip")} · {uncategorizedCount}
                    </FilterChip>
                  )}
                </div>
              )}
            </div>
            <ProductDialog
              open={productOpen}
              onOpenChange={setProductOpen}
              onSaved={(saved) => {
                if (saved.stock > 0) {
                  addProduct(saved);
                } else {
                  toast.warning(t("productNoStock", { name: saved.name }));
                }
              }}
            />

            {filtered.length === 0 ? (
              <EmptyState icon={Package} text={t("noResults")} />
            ) : (
              <VirtualProductGrid
                products={filtered}
                tileSize={settings?.tileSize || "medium"}
                renderTile={(p) => (
                  <ProductTile
                    key={p.id}
                    product={p}
                    onClick={addProduct}
                    priceType={defaultPriceType}
                    tileSize={settings?.tileSize || "medium"}
                    selectedQty={p.id === undefined ? undefined : cartQuantityByProduct.get(p.id)}
                  />
                )}
              />
            )}
          </div>
        </div>

        {/* RIGHT: current sale */}
        <aside className="bg-card border-t lg:border-t-0 lg:border-s border-border h-[62%] lg:h-full flex flex-col min-w-0 shrink-0 overflow-y-auto lg:overflow-hidden">
          <div className="p-3 border-b border-border shrink-0 space-y-2">
            {editing && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/50 bg-primary/10 px-2.5 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold">
                    {t("editingSale")} · {editing.invoiceNumber || `#${editing.id}`}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">{fmtDate(editing.date)}</p>
                </div>
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="shrink-0 text-[11px] font-medium text-destructive hover:underline"
                >
                  {t("cancelEdit")}
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <SearchableSelect
                  value={customerId}
                  onChange={setCustomerId}
                  options={customers.map((c) => ({ value: String(c.id), label: c.name }))}
                  placeholder={t("walkInCustomer")}
                  searchPlaceholder={t("searchCustomer")}
                  emptyLabel={t("noCustomerFound")}
                />
              </div>
              <button
                type="button"
                onClick={() => setCustomerOpen(true)}
                title={t("addCustomer")}
                aria-label={t("addCustomer")}
                className="h-10 w-10 shrink-0 rounded-xl bg-primary text-primary-foreground inline-flex items-center justify-center hover:bg-primary/90 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
              </button>
              <DateInput
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                aria-label={t("date")}
              />
              {lines.length > 0 && (
                <button onClick={() => setLines([])} className="text-[11px] text-destructive hover:underline shrink-0">
                  {t("clearCart")}
                </button>
              )}
            </div>

            <Segmented
              value={defaultPriceType}
              onChange={(v) => applyPriceType(v as PriceTier)}
              options={SALE_TIERS.map((tier) => ({ value: tier.id, label: t(tier.labelKey) }))}
              className="w-full [&>*]:flex-1 [&>*]:justify-center"
            />

            <ContactDialog
              open={customerOpen}
              onOpenChange={setCustomerOpen}
              type="customer"
              onSaved={(saved) => {
                setCustomerId(String(saved.id));
                toast.success(t("customerSelected", { name: saved.name }));
              }}
            />

          </div>

          <div ref={cartBodyRef} className="flex-1 min-h-[9rem] lg:min-h-0 overflow-y-auto p-2 space-y-1.5">
            {computed.length === 0 ? (
              <div className="h-full min-h-[150px] rounded-xl border border-dashed border-border flex flex-col items-center justify-center text-center gap-2 p-4">
                <ShoppingCart className="w-7 h-7 text-muted-foreground/60" />
                <p className="text-sm font-medium">{t("emptyCart")}</p>
                <p className="text-[11px] text-muted-foreground">{t("emptyCartHint")}</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-[64px_84px_minmax(0,1fr)_20px] items-center gap-1.5 px-2 pb-0.5">
                  <span className="eyebrow text-center">{t("colQty")}</span>
                  <span className="eyebrow text-end">{t("colPrice")}</span>
                  <span className="eyebrow text-end">{t("colTotal")}</span>
                  <span />
                </div>
                {computed.map((c, idx) => (
                  <div key={idx} data-pid={c.product.id}>
                    <CartItem
                      line={c}
                      onQty={(q) => changeQty(idx, q)}
                      onPriceType={(v) => updateLine(idx, { priceType: v })}
                      onManualSell={(v) => updateLine(idx, { manualSell: v })}
                      onRemove={() => removeLine(idx)}
                    />
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="border-t border-border p-3 space-y-2 shrink-0">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("itemsCountLabel")}</span>
              <span className="num">{computed.length} · {computed.reduce((a, c) => a + c.quantity, 0)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground shrink-0">{t("discountLabel")}</span>
              <input
                type="number" inputMode="decimal" min="0" step="any"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0"
                aria-label={t("discountLabel")}
                data-testid="sale-discount"
                className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs num"
              />
              <button type="button" onClick={() => setDiscountPct((v) => !v)} data-testid="sale-discount-mode"
                className="h-8 w-9 shrink-0 rounded-lg border border-border text-[11px] font-semibold hover:border-primary/40">
                {discountPct ? "%" : "DH"}
              </button>
            </div>
            <input
              type="text" value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={t("notePlaceholder")} aria-label={t("noteLabel")} data-testid="sale-note"
              className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
            />
            {discount > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("subtotalLabel")}</span>
                  <span className="num" data-testid="sale-subtotal">{fmtMoney(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("discountLabel")}</span>
                  <span className="num">-{fmtMoney(discount)}</span>
                </div>
              </>
            )}
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>{t("totalLabel")}</span>
              <span className="num">{fmtMoney(total)}</span>
            </div>
            {computed.length > 0 && (
              <>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t("paid")}</span>
                  <span className="num">{fmtMoney(effectivePaid)}</span>
                </div>
                <div className={`flex items-center justify-between text-xs font-medium ${total - effectivePaid > 0.001 ? "text-destructive" : "text-muted-foreground"}`}>
                  <span>{t("remainingLabel")}</span>
                  <span className="num">{fmtMoney(Math.max(0, total - effectivePaid))}</span>
                </div>
              </>
            )}

            <div className="grid grid-cols-3 gap-1">
              {methods.map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setPaymentMethod(m.v)}
                  className={`h-8 rounded-lg border text-[11px] font-medium transition-colors ${
                    paymentMethod === m.v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {([
                { v: "full", label: t("paidFull") },
                { v: "partial", label: t("partPaid") },
                { v: "credit", label: t("onCredit") },
              ] as const).map((s) => (
                <button
                  key={s.v}
                  type="button"
                  onClick={() => setPaymentStatus(s.v)}
                  className={`h-8 rounded-lg border text-[11px] font-medium transition-colors ${
                    paymentStatus === s.v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:border-primary/40"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {paymentStatus === "partial" && (
              <Input
                ref={paidRef}
                type="number"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                placeholder={t("paidPlaceholder", { amount: fmtMoney(total) })}
                className="h-9"
              />
            )}

            <Button
              variant="hero"
              size="lg"
              className="w-full"
              disabled={computed.length === 0 || saving}
              onClick={() => setDocOpen(true)}
            >
              <CheckCircle2 className="w-4 h-4" /> {editing ? t("updateSale") : t("completeSale")}
            </Button>
          </div>
        </aside>
      </div>

      <Dialog open={docOpen} onOpenChange={setDocOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("askDoc")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <DocTypeToggle value={docType} onChange={setDocType} />
            <p className="text-xs text-muted-foreground">
              {t("grandTotal")}: <strong className="num">{fmtMoney(total)}</strong> · {t("paid")}:{" "}
              <strong className="num">{fmtMoney(effectivePaid)}</strong>
            </p>
          </div>
          <DialogFooter>
            <div className="grid grid-cols-2 gap-2 w-full">
              <Button
                variant="secondary"
                onClick={() => {
                  setDocOpen(false);
                  submit(false);
                }}
              >
                {t("noDoc")}
              </Button>
              <Button
                variant="hero"
                onClick={() => {
                  setDocOpen(false);
                  submit(true);
                }}
              >
                <FileText className="w-4 h-4" /> {t("printDoc")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ----- product tile ----- */
export const ProductTile = memo(function ProductTile({
  product,
  onClick,
  hidePrice,
  allowOutOfStock,
  badge,
  selectedQty,
  priceType = "normal",
  tileSize = "medium",
}: {
  product: Product;
  onClick: (product: Product) => void;
  hidePrice?: boolean;
  allowOutOfStock?: boolean;
  badge?: string;
  selectedQty?: number;
  priceType?: "normal" | "wholesale" | "special";
  tileSize?: "big" | "medium" | "petit";
}) {
  const out = product.stock <= 0;
  const disabled = out && !allowOutOfStock;
  const margin =
    priceType === "wholesale"
      ? product.marginWholesale
      : priceType === "special"
      ? product.marginSpecial
      : product.marginNormal;
  const sell = (product.lastPurchasePrice || 0) + (margin || 0);
  const isSelected = (selectedQty || 0) > 0;
  const pad = tileSize === "big" ? "p-2" : tileSize === "petit" ? "p-2" : "p-3";
  const nameCls =
    tileSize === "big"
      ? "font-medium text-[13px] line-clamp-2 leading-tight"
      : tileSize === "petit"
      ? "font-medium text-xs line-clamp-2 leading-tight"
      : "font-medium text-sm line-clamp-2 leading-tight";
  const priceCls =
    tileSize === "big"
      ? "font-semibold text-sm mt-1 truncate"
      : tileSize === "petit"
      ? "font-semibold text-xs mt-1 truncate"
      : "font-semibold text-sm mt-1 truncate";
  const iconCls = tileSize === "big" ? "w-7 h-7" : tileSize === "petit" ? "w-6 h-6" : "w-8 h-8";
  const imgCls = tileSize === "big" ? "aspect-square" : tileSize === "petit" ? "h-24" : "h-36";
  return (
    <button
      onClick={() => onClick(product)}
      disabled={disabled}
      title={product.name}
      className={`pos-catalog-item group relative text-start glass-card rounded-xl ${pad} transition-colors hover:border-primary/40 ${
        disabled ? "opacity-45 cursor-not-allowed" : ""
      } ${isSelected ? "ring-1 ring-primary border-primary" : ""}`}
    >
      {isSelected && (
        <span className="absolute top-1 end-1 z-10 min-w-[20px] h-[20px] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-semibold flex items-center justify-center ring-2 ring-card animate-scale-in">
          ×{selectedQty}
        </span>
      )}
      <div className={`relative rounded-lg overflow-hidden mb-1.5 ${imgCls}`}>
        <CatalogImage src={product.image} alt={product.name} iconSize={iconCls} frame="h-full" />
        <span className="absolute top-1 start-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-border bg-card/95">
          {product.stock}
        </span>
        {badge && (
          <span className="absolute bottom-1 end-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-warning text-warning-foreground">
            {badge}
          </span>
        )}
      </div>
      <p className={nameCls}>{product.name}</p>
      {!hidePrice && <p className={priceCls}>{fmtMoney(sell)}</p>}
    </button>
  );
}, (previous, next) =>
  previous.product.id === next.product.id &&
  previous.product.stock === next.product.stock &&
  previous.product.name === next.product.name &&
  previous.product.image === next.product.image &&
  previous.product.lastPurchasePrice === next.product.lastPurchasePrice &&
  previous.product.marginNormal === next.product.marginNormal &&
  previous.product.marginWholesale === next.product.marginWholesale &&
  previous.product.marginSpecial === next.product.marginSpecial &&
  previous.selectedQty === next.selectedQty &&
  previous.hidePrice === next.hidePrice &&
  previous.allowOutOfStock === next.allowOutOfStock &&
  previous.badge === next.badge &&
  previous.priceType === next.priceType &&
  previous.tileSize === next.tileSize);

/* ----- cart item ----- */
function CartItem({
  line,
  onQty,
  onPriceType,
  onManualSell,
  onRemove,
}: {
  line: CartLine & {
    purchaseBase: number;
    margin: number;
    unitSell: number;
    lineTotal: number;
    lineProfit: number;
  };
  onQty: (q: number) => void;
  onPriceType: (v: CartLine["priceType"]) => void;
  onManualSell: (v: number) => void;
  onRemove: () => void;
}) {
  const { t } = useT(dict);
  const { t: tPos } = useT(posDict);
  const [padQty, setPadQty] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);

  const tiers = [
    { id: "normal", label: t("priceTypeInstallment"), price: line.purchaseBase + (line.product.marginNormal || 0) },
    { id: "special", label: t("priceTypeSemiWholesale"), price: line.purchaseBase + (line.product.marginSpecial || 0) },
    { id: "wholesale", label: t("priceTypeWholesale"), price: line.purchaseBase + (line.product.marginWholesale || 0) },
  ];

  return (
    <div className="bg-secondary/50 rounded-lg px-2 py-1.5">
      <div className="grid grid-cols-[64px_84px_minmax(0,1fr)_20px] items-center gap-x-1.5 gap-y-1">
        <div className="col-span-4 flex items-center gap-2 min-w-0">
          <div className="w-9 shrink-0">
            <CatalogImage src={line.product.image} alt="" rounded="rounded-md" iconSize="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium leading-tight break-words">{line.product.name}</p>
            <p className="text-[10px] text-muted-foreground leading-tight mt-0.5 truncate">
              {line.product.unit ? `${line.product.unit} · ` : ""}{t("stockShort")}: {line.product.stock}
              {" · "}{line.priceType === "manual" ? t("priceManual") : line.priceType === "wholesale" ? t("priceTypeWholesale") : line.priceType === "special" ? t("priceTypeSemiWholesale") : t("priceTypeInstallment")}
            </p>
          </div>
        </div>

        <div className="flex items-center bg-card border border-border rounded-md overflow-hidden h-7">
          <button
            type="button"
            onClick={() => onQty(Math.max(0.001, line.quantity - 1))}
            className="w-[18px] h-7 inline-flex items-center justify-center hover:bg-secondary"
            aria-label="-"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setPadQty(true)}
            className="flex-1 min-w-0 h-7 text-[11px] font-semibold tabular-nums hover:bg-secondary"
            title={t("enterQty")}
          >
            {line.quantity}
          </button>
          <button
            type="button"
            onClick={() => onQty(line.quantity + 1)}
            className="w-[18px] h-7 inline-flex items-center justify-center hover:bg-secondary"
            aria-label="+"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPriceOpen(true)}
          title={t("editPrice")}
          className="h-7 rounded-md bg-card border border-border px-1 text-[11px] font-semibold tabular-nums truncate hover:border-primary/50 transition-colors"
        >
          {fmtMoney(line.unitSell)}
        </button>

        <p className="text-end text-xs font-semibold tabular-nums truncate">{fmtMoney(line.lineTotal)}</p>

        <button
          type="button"
          onClick={onRemove}
          className="w-[22px] h-7 inline-flex items-center justify-center rounded text-destructive hover:bg-destructive/10"
          aria-label={t("clearCart")}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <NumberPadDialog
        open={padQty}
        onOpenChange={setPadQty}
        title={t("qtyDialogTitle")}
        subtitle={t("qtyDialogSubtitle", { name: line.product.name, stock: line.product.stock, unit: line.product.unit || tPos("unit") })}
        unit={line.product.unit || tPos("unit")}
        value={line.quantity}
        min={0.001}
        max={line.product.stock}
        onConfirm={onQty}
      />
      <PriceEditorDialog
        open={priceOpen}
        onOpenChange={setPriceOpen}
        title={t("priceDialogTitle")}
        subtitle={line.product.name}
        unit={t("currency")}
        value={line.unitSell}
        tiers={tiers}
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        onConfirm={(price, tierId) => {
          if (tierId) {
            onPriceType(tierId as CartLine["priceType"]);
          } else {
            onPriceType("manual");
            onManualSell(price);
          }
        }}
      />
    </div>
  );
}
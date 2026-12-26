import { useLiveQuery } from "dexie-react-hooks";
import { useCategoryRows, useProducts, useSettings } from "@/lib/live-store";
import { useNavigate, useSearchParams } from "@/lib/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { db, ensureSettings, type Product, type PurchaseBatch, type PaymentMethod } from "@/lib/db";
import { toDateInput, todayDateInput } from "@/lib/date-filters";
import { fmtMoney, fmtDate } from "@/lib/format";
import { useDebounced } from "@/hooks/use-debounced";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import { ShoppingCart, FileText, Package, PackagePlus, Minus, Plus, Trash2, CheckCircle2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { printPurchaseDoc, type DocType } from "@/lib/invoice";
import SearchableSelect from "@/components/SearchableSelect";
import ContactDialog from "@/components/ContactDialog";
import ProductDialog from "@/components/ProductDialog";
import { movementActor, writeMovement } from "@/lib/stock";
import { ProductTile } from "@/pages/Sales";
import CatalogImage from "@/components/CatalogImage";
import NumberPadDialog from "@/components/NumberPadDialog";
import PriceEditorDialog from "@/components/pos/PriceEditorDialog";
import DocTypeToggle from "@/components/DocTypeToggle";
import { useT } from "@/hooks/use-t";
import PageHeader from "@/components/ui/page-header";
import SearchBar from "@/components/SearchBar";
import TileSizeButton from "@/components/TileSizeButton";
import VirtualProductGrid from "@/components/pos/VirtualProductGrid";
import EmptyState from "@/components/ui/empty-state";
import FilterChip from "@/components/ui/filter-chip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import dict from "@/locales/purchases";
import posDict from "@/locales/pos";


import { logActivity } from "@/lib/activity";


type PurchaseGroup = {
  groupKey: string;
  id: number | string;
  invoiceNumber?: string;
  date: number;
  supplierName: string;
  total: number;
  paid: number;
  note?: string;
  paymentMethod?: PaymentMethod;
  items: { productName: string; quantity: number; unitPrice: number; lineTotal: number }[];
};

type PurchaseLine = {
  product: Product;
  quantity: number;
  unitPrice: number;
};

/** A confirmed purchase invoice opened for correction: its rows stay the same records. */
type EditingPurchase = {
  key: number;
  groupId?: number;
  invoiceNumber?: string;
  date: number;
  rows: PurchaseBatch[];
};

export function NewPurchase() {
  const nav = useNavigate();
  const { t, lang } = useT(dict);
  const { t: tPos } = useT(posDict);
  const products = useProducts();
  const suppliers = useLiveQuery(() => db.suppliers.toArray()) || [];
  const categoryRows = useCategoryRows();
  const [activeCategory, setActiveCategory] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 100);
  const [supplierId, setSupplierId] = useState<string>("");
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [paid, setPaid] = useState("");
  const [note, setNote] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [discountPct, setDiscountPct] = useState(false);
  const submitLock = useRef(false);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const settings = useSettings();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [docType, setDocType] = useState<DocType>("ticket");

  useEffect(() => {
    setPaymentMethod((localStorage.getItem("vf_payment_method") as PaymentMethod) || "cash");
    setDocType((localStorage.getItem("vf_doc_type") as DocType) || "ticket");
  }, []);
  const [paymentStatus, setPaymentStatus] = useState<"full" | "partial" | "credit">("full");
  const [docOpen, setDocOpen] = useState(false);
  const cartBodyRef = useRef<HTMLDivElement>(null);
  const [scrollToId, setScrollToId] = useState<number | null>(null);
  const [searchParams] = useSearchParams();
  const [editing, setEditing] = useState<EditingPurchase | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(todayDateInput());
  const [saving, setSaving] = useState(false);
  const editLoadedRef = useRef(false);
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

  /** ?edit=<groupId> loads that confirmed purchase into the cart and switches to update mode. */
  useEffect(() => {
    if (!editId || editLoadedRef.current || !products.length) return;
    editLoadedRef.current = true;
    (async () => {
      let rows = await db.purchases.where("groupId").equals(editId).toArray();
      if (rows.length === 0) {
        const single = await db.purchases.get(editId);
        if (single) rows = [single];
      }
      if (rows.length === 0 || rows.some((r) => r.voided)) {
        toast.error(t("editNotFound"));
        return;
      }
      rows.sort((a, b) => (a.id || 0) - (b.id || 0));
      const first = rows[0];
      const byId = new Map(products.map((p) => [p.id!, p]));
      const nextLines: PurchaseLine[] = [];
      rows.forEach((row) => {
        const product = byId.get(row.productId);
        if (!product) return;
        nextLines.push({ product, quantity: row.quantity, unitPrice: row.unitPrice });
      });
      const paidTotal = rows.reduce((a, r) => a + r.paid, 0);
      const grandTotal = rows.reduce((a, r) => a + r.total, 0);
      const remaining = Math.max(0, grandTotal - paidTotal);
      setEditing({
        key: editId,
        groupId: first.groupId,
        invoiceNumber: first.invoiceNumber,
        date: first.date,
        rows,
      });
      setLines(nextLines);
      setSupplierId(first.supplierId ? String(first.supplierId) : "");
      setPaymentMethod(first.paymentMethod || "cash");
      setNote(first.note || "");
      const rowDiscount = rows.reduce((a, r) => a + (r.discount || 0), 0);
      setDiscountInput(rowDiscount > 0 ? String(Math.round(rowDiscount * 100) / 100) : "");
      setDiscountPct(false);
      setPurchaseDate(toDateInput(first.date));
      setPaymentStatus(remaining <= 0.001 ? "full" : paidTotal > 0.001 ? "partial" : "credit");
      setPaid(paidTotal ? String(paidTotal) : "");
    })();
  }, [editId, products, t]);

  // Leaving the edit URL (sidebar navigation) starts a clean purchase.
  useEffect(() => {
    if (editId || !editLoadedRef.current) return;
    editLoadedRef.current = false;
    setEditing(null);
    setLines([]);
    setPaid("");
    setSupplierId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setPurchaseDate(todayDateInput());
  }, [editId]);

  const cancelEdit = () => {
    setEditing(null);
    editLoadedRef.current = false;
    setLines([]);
    setPaid("");
    setSupplierId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setPurchaseDate(todayDateInput());
    nav("/history?tab=purchases");
  };

  const grossLines = useMemo(
    () => lines.map((line) => ({ ...line, lineGross: line.quantity * line.unitPrice })),
    [lines],
  );
  const subtotal = grossLines.reduce((sum, line) => sum + line.lineGross, 0);
  const rawDiscount = Math.max(0, parseFloat(discountInput) || 0);
  const discount = Math.round(Math.min(subtotal, discountPct ? (subtotal * Math.min(100, rawDiscount)) / 100 : rawDiscount) * 100) / 100;
  /** Each line carries its proportional share of the invoice discount (last line takes the rounding remainder). */
  const computed = useMemo(() => {
    let left = discount;
    return grossLines.map((line, i) => {
      const share = i === grossLines.length - 1 ? left : Math.round(((subtotal > 0 ? (line.lineGross / subtotal) * discount : 0)) * 100) / 100;
      left = Math.round((left - share) * 100) / 100;
      return { ...line, lineDiscount: share, lineTotal: Math.round((line.lineGross - share) * 100) / 100 };
    });
  }, [grossLines, discount, subtotal]);
  const total = Math.round((subtotal - discount) * 100) / 100;
  const itemsCount = computed.reduce((sum, line) => sum + line.quantity, 0);

  const uncategorizedCount = useMemo(() => products.filter((p) => !(p.category || "").trim()).length, [products]);
  const categories = useMemo(() => {
    const byName = new Map<string, { name: string; image?: string; count: number; sold: number }>();
    categoryRows.forEach((c) => {
      const name = c.name.trim();
      if (name) byName.set(name, { name, image: c.image, count: 0, sold: 0 });
    });
    products.forEach((p) => {
      const name = (p.category || "").trim();
      if (!name) return;
      const existing = byName.get(name) || { name, image: undefined, count: 0, sold: 0 };
      byName.set(name, { ...existing, image: existing.image || p.image, count: existing.count + 1, sold: 0 });
    });
    const regular = Array.from(byName.values()).sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name));
    return [
      { key: "__all__", name: t("allProductsCategory"), count: products.length, subtitle: t("allProductsCategory") },
      ...regular,
    ];
  }, [products, categoryRows, t]);

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    let list = products;
    if (activeCategory === "__none__") list = list.filter((p) => !(p.category || "").trim());
    else if (activeCategory && activeCategory !== "__all__") list = list.filter((p) => (p.category || "").trim() === activeCategory);
    if (term) list = list.filter((p) => p.name.toLowerCase().includes(term) || (p.barcode || "").includes(term));
    return list;
  }, [products, debouncedSearch, activeCategory]);

  const cartQuantityByProduct = useMemo(() => {
    const quantities = new Map<number, number>();
    lines.forEach((line) => {
      if (line.product.id !== undefined) quantities.set(line.product.id, line.quantity);
    });
    return quantities;
  }, [lines]);

  const pickProduct = useCallback((p: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((line) => line.product.id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { product: p, quantity: 1, unitPrice: p.lastPurchasePrice || 0 }];
    });
    setScrollToId(p.id!);
  }, []);

  const updateLine = useCallback((idx: number, patch: Partial<PurchaseLine>) =>
    setLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line))), []);

  const removeLine = useCallback((idx: number) => setLines((prev) => prev.filter((_, i) => i !== idx)), []);

  /**
   * Updates the confirmed purchase being edited.
   */
  const saveEdit = async (printAfter: boolean) => {
    if (!editing || saving) return;
    if (computed.length === 0) {
      toast.error(t("addProductError"));
      return;
    }
    for (const line of computed) {
      if (line.quantity <= 0 || line.unitPrice <= 0) {
        toast.error(t("completeQtyPriceError", { name: line.product.name }));
        return;
      }
    }

    const finalPaid =
      paymentStatus === "full"
        ? total
        : paymentStatus === "credit"
        ? 0
        : Math.min(total, Math.max(0, parseFloat(paid) || 0));
    if (!supplierId && total - finalPaid > 0.001) {
      toast.error(t("supplierRequiredDebt"));
      return;
    }
    const dateTs = purchaseDate ? new Date(`${purchaseDate}T12:00:00`).getTime() : editing.date;
    const supId = supplierId ? Number(supplierId) : undefined;
    const supName = suppliers.find((s) => s.id === supId)?.name || "—";
    const actor = await movementActor();

    setSaving(true);
    try {
      await db.transaction("rw", [db.purchases, db.products, db.movements], async () => {
        const oldQty = new Map<number, number>();
        editing.rows.forEach((r) => oldQty.set(r.productId, (oldQty.get(r.productId) || 0) + r.quantity));
        const newQty = new Map<number, number>();
        computed.forEach((l) => newQty.set(l.product.id!, (newQty.get(l.product.id!) || 0) + l.quantity));

        for (const pid of new Set([...oldQty.keys(), ...newQty.keys()])) {
          const delta = (newQty.get(pid) || 0) - (oldQty.get(pid) || 0);
          if (Math.abs(delta) < 1e-9) continue;
          const p = await db.products.get(pid);
          if (!p) throw new Error(`Product not found: ${pid}`);
          await writeMovement({
            ...actor,
            product: p,
            type: "adjustment",
            delta,
            date: dateTs,
            refType: "purchase",
            refId: editing.groupId ?? editing.key,
            reference: editing.invoiceNumber,
            partyName: supName,
            note: "purchase edit",
          });
        }

        let remainingPaid = Math.min(finalPaid, total);
        const keptIds = new Set<number>();
        for (const line of computed) {
          const linePaid = Math.min(line.lineTotal, Math.max(remainingPaid, 0));
          remainingPaid -= linePaid;
          const existing = editing.rows.find(
            (r) => r.productId === line.product.id && r.id !== undefined && !keptIds.has(r.id),
          );
          const patch = {
            productId: line.product.id!,
            supplierId: supId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            total: line.lineTotal,
            discount: line.lineDiscount > 0 ? line.lineDiscount : undefined,
            paid: linePaid,
            date: dateTs,
            invoiceNumber: editing.invoiceNumber,
            note: note.trim() || undefined,
            remaining: Math.max(0, line.lineTotal - linePaid),
            paymentMethod,
          };
          if (existing?.id) {
            keptIds.add(existing.id);
            await db.purchases.update(existing.id, patch);
          } else {
            await db.purchases.add({ ...patch, groupId: editing.groupId ?? editing.key });
          }
        }
        for (const row of editing.rows) {
          if (row.id && !keptIds.has(row.id)) await db.purchases.delete(row.id);
        }

        for (const line of computed) {
          const p = await db.products.get(line.product.id!);
          if (p) {
            await db.products.update(p.id!, {
              firstPurchasePrice: p.firstPurchasePrice ?? line.unitPrice,
              lastPurchasePrice: line.unitPrice,
            });
          }
        }
      });
    } catch (err: any) {
      setSaving(false);
      toast.error(err.message || t("addProductError"));
      return;
    }
    setSaving(false);

    const label = editing.invoiceNumber || `#${editing.key}`;
    const before = editing.rows.map((r) => `${r.productId}×${r.quantity}@${r.unitPrice}`).join(", ");
    const after = computed.map((l) => `${l.product.id}×${l.quantity}@${l.unitPrice}`).join(", ");
    const beforeTotal = editing.rows.reduce((a, r) => a + r.total, 0);
    await logActivity(
      "purchase_edit",
      `${label} | was: ${before} | now: ${after} | total ${beforeTotal} → ${total} | paid ${finalPaid}`,
    );
    toast.success(t("purchaseUpdated", { invoiceNumber: label }));

    if (printAfter) {
      const s = await ensureSettings();
      printPurchaseDoc(
        {
          id: editing.groupId ?? editing.key,
          invoiceNumber: editing.invoiceNumber,
          date: dateTs,
          supplierName: supName,
          total,
          paid: finalPaid,
          note: note.trim() || undefined,
          discount: discount > 0 ? discount : undefined,
          items: computed.map((line) => ({
            productName: line.product.name,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineGross,
          })),
        },
        s,
        docType,
      );
    }

    setEditing(null);
    editLoadedRef.current = false;
    setLines([]);
    setPaid("");
    setSupplierId("");
    setNote("");
    setPaymentStatus("full");
    setPurchaseDate(todayDateInput());
    nav("/history?tab=purchases");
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
    if (!supplierId && total - (paymentStatus === "full" ? total : paymentStatus === "credit" ? 0 : Math.min(total, Math.max(0, parseFloat(paid) || 0))) > 0.001) {
      toast.error(t("supplierRequiredDebt"));
      return;
    }
    if (rawDiscount > 0 && !discountPct && rawDiscount > subtotal + 0.001) {
      toast.error(t("discountTooBig"));
      return;
    }
    if (computed.length === 0) {
      toast.error(t("addProductError"));
      return;
    }
    for (const line of computed) {
      if (line.quantity <= 0 || line.unitPrice <= 0) {
        toast.error(t("completeQtyPriceError", { name: line.product.name }));
        return;
      }
    }
    const finalPaid =
      paymentStatus === "full"
        ? total
        : paymentStatus === "credit"
        ? 0
        : Math.min(total, Math.max(0, parseFloat(paid) || 0));
    const date = !purchaseDate || purchaseDate === todayDateInput() ? Date.now() : new Date(`${purchaseDate}T12:00:00`).getTime();
    const actor = await movementActor();

    let invoiceNumber = "";
    const groupId = date;
    try {
      await db.transaction("rw", [db.purchases, db.products, db.settings, db.suppliers, db.movements], async () => {
        // Increment purchase sequence atomically with the purchase creation
        const rows = await db.settings.toArray();
        const s = rows[0];
        if (!s?.id) throw new Error("Settings not initialized");
        const next = (s.purchaseSeq || 0) + 1;
        await db.settings.update(s.id, { purchaseSeq: next });
        invoiceNumber = `P-${String(next).padStart(6, "0")}`;

        const supId = supplierId ? Number(supplierId) : undefined;
        const supName = suppliers.find((s) => s.id === supId)?.name || "—";

        // Create purchase batches and update stock
        let remainingPaid = finalPaid;
        for (const line of computed) {
          const linePaid = Math.min(line.lineTotal, Math.max(remainingPaid, 0));
          remainingPaid -= linePaid;
          const batch: PurchaseBatch = {
            productId: line.product.id!,
            supplierId: supId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            total: line.lineTotal,
            discount: line.lineDiscount > 0 ? line.lineDiscount : undefined,
            paid: linePaid,
            date,
            groupId,
            invoiceNumber,
            note: note.trim() || undefined,
            remaining: Math.max(0, line.lineTotal - linePaid),
            paymentMethod,
          };
          await db.purchases.add(batch);
          const p = await db.products.get(line.product.id!);
          if (p) {
            await writeMovement({
              ...actor,
              product: p,
              type: "purchase",
              quantity: line.quantity,
              unitCost: line.unitPrice,
              date,
              refType: "purchase",
              refId: groupId,
              reference: invoiceNumber,
              partyName: supName,
            });
            await db.products.update(p.id!, {
              firstPurchasePrice: p.firstPurchasePrice ?? line.unitPrice,
              lastPurchasePrice: line.unitPrice,
            });
          }
        }
      });
    } catch (err: any) {
      toast.error(err.message || t("addProductError"));
      return;
    }
    toast.success(t("purchaseRecorded", { invoiceNumber }));
    await logActivity("purchase_create", `${invoiceNumber} — ${computed.length} — ${total.toFixed(2)}`, { type: "purchase", id: `g${groupId}` });
    if (printAfter) {
      const s = await ensureSettings();
      const supplierName = suppliers.find((supplier) => supplier.id === (supplierId ? Number(supplierId) : undefined))?.name || "—";
      printPurchaseDoc(
        {
          id: groupId,
          invoiceNumber,
          date,
          supplierName,
          total,
          paid: finalPaid,
          note: note.trim() || undefined,
          discount: discount > 0 ? discount : undefined,
          items: computed.map((line) => ({
            productName: line.product.name,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            lineTotal: line.lineGross,
          })),
        },
        s,
        docType,
      );
    }
    setLines([]);
    setPaid("");
    setSupplierId("");
    setNote("");
    setDiscountInput("");
    setPaymentStatus("full");
    setSearch("");
    setPurchaseDate(todayDateInput());
  };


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

  const hasSupplier = !!supplierId;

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
                placeholder={t("searchProductPlaceholder")}
              />
                </div>
                <TileSizeButton field="tileSize" />
              </div>
            </div>
            <ProductDialog
              open={productOpen}
              onOpenChange={setProductOpen}
              onSaved={(saved) => {
                pickProduct(saved);
                toast.success(t("productCreated", { name: saved.name }));
              }}
            />

            <div data-testid="category-chips" className="flex flex-wrap gap-1.5 max-h-[7.5rem] overflow-y-auto overflow-x-hidden pb-1">
              <FilterChip active={!activeCategory || activeCategory === "__all__"} onClick={() => setActiveCategory("__all__")}>
                {t("allProductsCategory")} · {products.length}
              </FilterChip>
              {categories.filter((c: any) => c.key !== "__all__").map((c: any) => (
                <FilterChip key={c.key || c.name} active={activeCategory === c.name} onClick={() => setActiveCategory(c.name)}>
                  {c.name} · {c.count}
                </FilterChip>
              ))}
              {uncategorizedCount > 0 && (
                <FilterChip active={activeCategory === "__none__"} onClick={() => setActiveCategory("__none__")}>
                  {t("uncategorizedChip")} · {uncategorizedCount}
                </FilterChip>
              )}
            </div>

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
                    onClick={pickProduct}
                    allowOutOfStock
                    hidePrice
                    tileSize={settings?.tileSize || "medium"}
                    selectedQty={p.id === undefined ? undefined : cartQuantityByProduct.get(p.id)}
                  />
                )}
              />
            )}
          </div>
        </div>

        {/* RIGHT: current purchase */}
        <aside className="bg-card border-t lg:border-t-0 lg:border-s border-border h-[62%] lg:h-full flex flex-col min-w-0 shrink-0 overflow-y-auto lg:overflow-hidden">
          <div className="p-3 border-b border-border shrink-0 space-y-2">
            {editing && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/50 bg-primary/10 px-2.5 py-1.5">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold">
                    {t("editingPurchase")} · {editing.invoiceNumber || `#${editing.key}`}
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
                  value={supplierId}
                  onChange={setSupplierId}
                  options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))}
                  placeholder={t("selectSupplier")}
                  searchPlaceholder={t("searchSupplier")}
                  emptyLabel={t("noSupplierFound")}
                />
              </div>
              <button
                type="button"
                onClick={() => setSupplierOpen(true)}
                title={t("addSupplier")}
                aria-label={t("addSupplier")}
                className="h-10 w-10 shrink-0 rounded-xl bg-primary text-primary-foreground inline-flex items-center justify-center hover:bg-primary/90 transition-colors"
              >
                <UserPlus className="w-4 h-4" />
              </button>
              <DateInput
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                aria-label={t("date")}
              />
              {lines.length > 0 && (
                <button onClick={() => setLines([])} className="text-[11px] text-destructive hover:underline shrink-0">
                  {t("clearCart")}
                </button>
              )}
            </div>

            <ContactDialog
              open={supplierOpen}
              onOpenChange={setSupplierOpen}
              type="supplier"
              onSaved={(saved) => {
                setSupplierId(String(saved.id));
                toast.success(t("supplierSelected", { name: saved.name }));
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
                {computed.map((line, idx) => (
                  <div key={idx} data-pid={line.product.id}>
                    <PurchaseCartItem
                      line={line}
                      onQty={(quantity) => updateLine(idx, { quantity: Math.max(0.001, quantity) })}
                      onUnitPrice={(unitPrice) => updateLine(idx, { unitPrice: Math.max(0, unitPrice) })}
                      onRemove={() => removeLine(idx)}
                    />
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="border-t border-border p-3 space-y-2 shrink-0">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t("subtotalLabel")}</span>
              <span className="num" data-testid="purchase-subtotal">{fmtMoney(subtotal)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground shrink-0">{t("discountLabel")}</span>
              <input
                type="number" inputMode="decimal" min="0" step="any"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0"
                aria-label={t("discountLabel")}
                data-testid="purchase-discount"
                className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs num"
              />
              <button type="button" onClick={() => setDiscountPct((v) => !v)}
                className="h-8 w-9 shrink-0 rounded-lg border border-border text-[11px] font-semibold hover:border-primary/40">
                {discountPct ? "%" : "DH"}
              </button>
            </div>
            {discount > 0 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t("discountLabel")}</span>
                <span className="num">-{fmtMoney(discount)}</span>
              </div>
            )}
            <input
              type="text" value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={t("notePlaceholder")} aria-label={t("noteLabel")} data-testid="purchase-note"
              className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs"
            />
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>{t("totalLabel")}</span>
              <span className="num" data-testid="purchase-total">{fmtMoney(total)}</span>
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
                type="number"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                placeholder={t("paidPlaceholder", { amount: fmtMoney(total) })}
                className="h-9"
              />
            )}

            {!hasSupplier && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-[11px] text-destructive">
                {t("selectSupplierWarning")}
              </p>
            )}

            <Button
              variant="hero"
              size="lg"
              className="w-full"
              disabled={computed.length === 0 || !hasSupplier || saving}
              onClick={() => setDocOpen(true)}
            >
              <CheckCircle2 className="w-4 h-4" /> {editing ? t("updatePurchase") : t("recordPurchase")}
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

function PurchaseCartItem({
  line,
  onQty,
  onUnitPrice,
  onRemove,
}: {
  line: PurchaseLine & { lineTotal: number; lineGross?: number; lineDiscount?: number };
  onQty: (q: number) => void;
  onUnitPrice: (p: number) => void;
  onRemove: () => void;
}) {
  const { t, lang } = useT(dict);
  const { t: tPos } = useT(posDict);
  const [padQty, setPadQty] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);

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
              {line.product.unit ? `${line.product.unit} · ` : ""}{lang === "ar" ? "المخزون" : lang === "fr" ? "Stock" : "Stock"}: {line.product.stock}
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
          {fmtMoney(line.unitPrice || 0)}
        </button>

        <p className="text-end text-xs font-semibold tabular-nums truncate">{fmtMoney(line.lineGross ?? line.lineTotal)}</p>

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
        subtitle={line.product.name}
        unit={line.product.unit || tPos("unit")}
        value={line.quantity}
        min={0.001}
        onConfirm={onQty}
      />
      <PriceEditorDialog
        open={priceOpen}
        onOpenChange={setPriceOpen}
        title={t("priceDialogTitle")}
        subtitle={line.product.name}
        unit={t("currency")}
        value={line.unitPrice || 0}
        confirmLabel={t("confirm")}
        cancelLabel={t("cancel")}
        onConfirm={(price) => onUnitPrice(price)}
      />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useProducts, useSettings } from "@/lib/live-store";
import { useLiveQuery } from "dexie-react-hooks";
import { db, ensureSettings, type MovementType, type PaymentMethod, type Product } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/DateInput";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Calculator, PlusCircle, UserPlus } from "lucide-react";
import NumberPadDialog from "@/components/NumberPadDialog";
import SearchableSelect from "@/components/SearchableSelect";
import CatalogImage from "@/components/CatalogImage";
import ContactDialog from "@/components/ContactDialog";
import ProductDialog from "@/components/ProductDialog";
import { useT } from "@/hooks/use-t";
import dict from "@/locales/stock";
import { fmtMoney } from "@/lib/format";
import { todayDateInput } from "@/lib/date-filters";
import { OPERATION_TYPES } from "@/lib/stock";
import { newRequestId, recordStockOperation, recordStockPurchase } from "@/lib/stock-ops";
import { previewStockDoc } from "@/lib/stock-doc";
import { docTypeOf } from "@/lib/invoice";
import type { StockDoc, StockDocKind } from "@/lib/db";

const PAYMENT_METHODS: { v: PaymentMethod; label: string }[] = [
  { v: "cash", label: "cash" },
  { v: "cheque", label: "cheque" },
  { v: "transfer", label: "transfer" },
];

function useProductOptions() {
  const products = useProducts();
  return useMemo(
    () => products.map((p) => ({ value: String(p.id), label: p.name, product: p })),
    [products],
  );
}

function dateToTs(value: string): number {
  if (!value) return Date.now();
  const d = new Date(`${value}T12:00:00`);
  return isNaN(d.getTime()) ? Date.now() : d.getTime();
}

/* ============================================================
   Stock in — recorded as a purchase invoice
   ============================================================ */
export function AddStockDialog({
  open,
  onOpenChange,
  productId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  productId?: number;
  onDone?: () => void;
}) {
  const { t } = useT(dict);
  const options = useProductOptions();
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) || [];
  const settings = useSettings();

  const [pid, setPid] = useState("");
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [supplierId, setSupplierId] = useState("");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [status, setStatus] = useState<"full" | "partial" | "credit">("full");
  const [paid, setPaid] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const requestId = useRef(newRequestId());
  const [padQty, setPadQty] = useState(false);
  const [padCost, setPadCost] = useState(false);

  const product = options.find((o) => o.value === pid)?.product;
  const supplier = suppliers.find((s) => String(s.id) === supplierId);

  useEffect(() => {
    if (!open) return;
    requestId.current = newRequestId();
    lock.current = false;
    setBusy(false);
    setPid(productId ? String(productId) : "");
    setQty("");
    setUnitCost("");
    setDate(todayDateInput());
    setSupplierId("");
    setMethod("cash");
    setStatus("full");
    setPaid("");
    setNote("");
  }, [open, productId]);

  const quantity = parseFloat(qty) || 0;
  const cost = parseFloat(unitCost) || 0;
  const total = quantity * cost;
  const paidAmount =
    status === "full" ? total : status === "credit" ? 0 : Math.min(total, Math.max(0, parseFloat(paid) || 0));
  const remaining = Math.max(0, total - paidAmount);
  const nextInvoice = `P-${String((settings?.purchaseSeq || 0) + 1).padStart(6, "0")}`;

  const pickProduct = (value: string) => {
    setPid(value);
    const picked = options.find((o) => o.value === value)?.product;
    setUnitCost(picked?.lastPurchasePrice ? String(picked.lastPurchasePrice) : "");
  };

  const submit = async () => {
    if (!product) {
      toast.error(t("productRequired"));
      return;
    }
    if (quantity <= 0) {
      toast.error(t("qtyRequired"));
      return;
    }
    if (lock.current) return; // double click / retry guard (synchronous, before any await)
    lock.current = true;
    setBusy(true);
    try {
      const { doc } = await recordStockPurchase({
        requestId: requestId.current,
        productId: product.id!,
        quantity,
        unitCost: cost,
        date: dateToTs(date),
        supplier: supplier ? { id: supplier.id!, name: supplier.name } : undefined,
        paymentMethod: method,
        paid: supplier ? paidAmount : total,
        note,
      });
      toast.success(t("addedStock"), settings ? { action: { label: t("viewDoc"), onClick: () => previewStockDoc(doc, settings, docTypeOf(settings.invoiceFormat || "a4")) } } : undefined);
      onOpenChange(false);
      onDone?.();
    } catch (err: any) {
      lock.current = false;
      toast.error(err?.message || t("qtyRequired"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{t("addStockTitle")}</DialogTitle>
          <p className="text-xs text-muted-foreground">{t("addStockSubtitle")}</p>
        </DialogHeader>

        <div className="grid min-h-0 gap-4 overflow-y-auto sm:grid-cols-2 [&>div:first-child]:sm:col-span-2 [&>p]:sm:col-span-2">
          {/* product */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>{t("product")}</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => setProductOpen(true)}
              >
                <PlusCircle className="w-3.5 h-3.5" /> {t("newProduct")}
              </Button>
            </div>
            <SearchableSelect
              value={pid}
              onChange={pickProduct}
              options={options.map(({ value, label }) => ({ value, label }))}
              placeholder={t("selectProduct")}
              searchPlaceholder={t("searchProduct")}
              emptyLabel={t("noProduct")}
            />
            <ProductDialog
              open={productOpen}
              onOpenChange={setProductOpen}
              onSaved={(saved) => {
                setPid(String(saved.id));
                setUnitCost(saved.lastPurchasePrice ? String(saved.lastPurchasePrice) : "");
                toast.success(t("productSelected", { name: saved.name }));
              }}
            />
            {product && (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/40 p-2">
                <div className="w-12 shrink-0">
                  <CatalogImage
                    src={product.image}
                    alt={product.name}
                    rounded="rounded-lg"
                    frame="aspect-square"
                    iconSize="w-5 h-5"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{product.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {t("stock")}: <span className="num">{product.stock}</span> {product.unit || t("unitDefault")}
                    {" · "}
                    {t("unitCost")}: <span className="num">{fmtMoney(product.lastPurchasePrice || 0)}</span>
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* qty + price */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>
                {t("qtyLabel")}
                {product?.unit ? ` (${product.unit})` : ""}
              </Label>
              <div className="relative">
                <Input
                  type="number"
                  inputMode="decimal"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="pe-10"
                />
                <button
                  type="button"
                  onClick={() => setPadQty(true)}
                  title={t("calc")}
                  className="absolute end-1 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                >
                  <Calculator className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <Label>{t("unitCost")}</Label>
              <div className="relative">
                <Input
                  type="number"
                  inputMode="decimal"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="pe-10"
                />
                <button
                  type="button"
                  onClick={() => setPadCost(true)}
                  title={t("calc")}
                  className="absolute end-1 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                >
                  <Calculator className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-secondary/40 px-3 py-2">
            <span className="text-xs text-muted-foreground">{t("totalCost")}</span>
            <span className="num text-base font-semibold">{fmtMoney(total)}</span>
          </div>

          {product && cost > 0 && (
            <div className="space-y-1.5">
              <Label>{t("sellingPrices")}</Label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: t("priceNormal"), margin: product.marginNormal || 0 },
                  { label: t("priceWholesale"), margin: product.marginWholesale || 0 },
                  { label: t("priceSpecial"), margin: product.marginSpecial || 0 },
                ].map((row) => (
                  <div key={row.label} className="rounded-lg border border-border px-2 py-1.5 text-center">
                    <p className="text-[10px] text-muted-foreground truncate">{row.label}</p>
                    <p className="num text-xs font-semibold">{fmtMoney(cost + row.margin)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* supplier */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>{t("supplierOptional")}</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => setSupplierOpen(true)}
              >
                <UserPlus className="w-3.5 h-3.5" /> {t("newSupplier")}
              </Button>
            </div>
            <SearchableSelect
              value={supplierId}
              onChange={setSupplierId}
              options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))}
              placeholder={t("noSupplier")}
              searchPlaceholder={t("searchSupplier")}
              emptyLabel={t("noSupplier")}
            />
            <ContactDialog
              open={supplierOpen}
              onOpenChange={setSupplierOpen}
              type="supplier"
              onSaved={(saved) => {
                setSupplierId(String(saved.id));
                toast.success(t("supplierSelected", { name: saved.name }));
              }}
            />
            <p className="text-[11px] text-muted-foreground">
              {supplier ? (
                <>
                  {t("invoiceAuto")}: <span className="num text-foreground">{nextInvoice}</span>
                </>
              ) : (
                t("supplierHint")
              )}
            </p>
          </div>

          {/* date */}
          <div>
            <Label>{t("dateLabel")}</Label>
            <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          {/* payment */}
          {supplier && (
            <div className="space-y-3 rounded-xl border border-border p-3">
              <div>
                <Label>{t("paymentOptional")}</Label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {PAYMENT_METHODS.map((m) => (
                    <button
                      key={m.v}
                      type="button"
                      onClick={() => setMethod(m.v)}
                      className={`h-9 rounded-lg border text-[11px] font-medium transition-colors ${
                        method === m.v
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      {t(m.label)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label>{t("paymentState")}</Label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { v: "full", label: t("paidFull") },
                      { v: "partial", label: t("partPaid") },
                      { v: "credit", label: t("onCredit") },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.v}
                      type="button"
                      onClick={() => setStatus(s.v)}
                      className={`h-9 rounded-lg border text-[11px] font-medium transition-colors ${
                        status === s.v
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {status === "partial" && (
                <Input
                  type="number"
                  inputMode="decimal"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                  placeholder={t("paidPlaceholder", { amount: fmtMoney(total) })}
                />
              )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{t("remainingAmount")}</span>
                <span className="num font-semibold">{fmtMoney(remaining)}</span>
              </div>
            </div>
          )}

          <div>
            <Label>{t("notesLabel")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <p className="text-[11px] text-muted-foreground">{t("opHint")}</p>
        </div>

        <DialogFooter>
          <div className="grid grid-cols-2 gap-2 w-full">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button variant="hero" onClick={submit} disabled={busy}>
              {t("save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      <NumberPadDialog
        open={padQty}
        onOpenChange={setPadQty}
        title={t("qtyLabel")}
        subtitle={product?.name}
        unit={product?.unit || t("unitDefault")}
        value={quantity}
        min={0.001}
        onConfirm={(v) => setQty(String(v))}
      />
      <NumberPadDialog
        open={padCost}
        onOpenChange={setPadCost}
        title={t("unitCost")}
        subtitle={product?.name}
        value={cost}
        onConfirm={(v) => setUnitCost(String(v))}
      />
    </Dialog>
  );
}

/* ============================================================
   Returns / damaged / expired / lost / adjustment
   ============================================================ */
const OP_LABEL: Record<string, string> = {
  customer_return: "customerReturnType",
  supplier_return: "supplierReturnType",
  damaged: "damagedType",
  expired: "expiredType",
  lost: "lostType",
  adjustment: "adjustmentType",
  inventory: "inventoryType",
  manual_in: "manualInType",
  manual_out: "manualOutType",
};
const OP_KINDS: StockDocKind[] = ["customer_return", "supplier_return", "damaged", "expired", "lost", "manual_in", "manual_out", "adjustment", "inventory"];

export function StockOperationDialog({
  open,
  onOpenChange,
  productId,
  defaultType = "customer_return",
  onDone,
  onAddStock,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  productId?: number;
  defaultType?: MovementType;
  onDone?: () => void;
  onAddStock?: () => void;
}) {
  const { t } = useT(dict);
  const settings = useSettings();
  const options = useProductOptions();
  const initialKind = (OP_KINDS as string[]).includes(defaultType) ? (defaultType as StockDocKind) : "customer_return";
  const [type, setType] = useState<StockDocKind>(initialKind);
  const [pid, setPid] = useState("");
  const [qty, setQty] = useState("");
  const [unitValue, setUnitValue] = useState("");
  const [condition, setCondition] = useState<"resalable" | "damaged">("resalable");
  const [party, setParty] = useState("");
  const [invoiceKey, setInvoiceKey] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const requestId = useRef(newRequestId());
  const [padQty, setPadQty] = useState(false);

  useEffect(() => {
    if (!open) return;
    requestId.current = newRequestId();
    lock.current = false;
    setBusy(false);
    setType(initialKind);
    setPid(productId ? String(productId) : "");
    setQty("");
    setUnitValue("");
    setCondition("resalable");
    setParty("");
    setInvoiceKey("");
    setNote("");
    setDate(todayDateInput());
  }, [open, productId]);

  // Original invoices a return can be linked to (recent first, bounded).
  const sales = useLiveQuery(
    () => (open && type === "customer_return" ? db.sales.orderBy("date").reverse().limit(300).toArray().then((r) => r.filter((x) => !x.voided)) : Promise.resolve([])),
    [open, type],
  ) || [];
  const purchaseRows = useLiveQuery(
    () => (open && type === "supplier_return" ? db.purchases.orderBy("date").reverse().limit(600).toArray().then((r) => r.filter((x) => !x.voided)) : Promise.resolve([])),
    [open, type],
  ) || [];
  const purchaseGroups = useMemo(() => {
    const m = new Map<string, { label: string; ids: number[]; productIds: number[] }>();
    for (const r of purchaseRows) {
      const k = r.groupId != null ? `g${r.groupId}` : `r${r.id}`;
      const g = m.get(k) || { label: r.invoiceNumber || `#${r.id}`, ids: [], productIds: [] };
      g.ids.push(r.id!); g.productIds.push(r.productId); m.set(k, g);
    }
    return m;
  }, [purchaseRows]);
  const invoiceOptions = type === "customer_return"
    ? sales.map((x) => ({ value: `s${x.id}`, label: `${x.invoiceNumber || `#${x.id}`}${x.customerName ? ` — ${x.customerName}` : ""}` }))
    : type === "supplier_return"
      ? [...purchaseGroups.entries()].map(([k, g]) => ({ value: k, label: g.label }))
      : [];
  const linkedSale = invoiceKey.startsWith("s") ? sales.find((x) => `s${x.id}` === invoiceKey) : undefined;
  const linkedPurchase = purchaseGroups.get(invoiceKey);

  const product = options.find((o) => o.value === pid)?.product;
  const isCount = type === "adjustment" || type === "inventory";
  const withPrice = type === "customer_return" || type === "supplier_return";
  const value = parseFloat(qty) || 0;
  const typeLabel = (k: string) => t(OP_LABEL[k]);

  const submit = async () => {
    if (!product) { toast.error(t("productRequired")); return; }
    if (!isCount && value <= 0) { toast.error(t("qtyRequired")); return; }
    if (isCount && (qty.trim() === "" || value < 0)) { toast.error(t("qtyRequired")); return; }
    const takesOut = ["supplier_return", "damaged", "expired", "lost", "manual_out"].includes(type);
    if (takesOut && value > product.stock) { toast.error(t("insufficient", { stock: product.stock })); return; }
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const { doc } = await recordStockOperation({
        requestId: requestId.current,
        kind: type,
        date: dateToTs(date),
        lines: [{
          productId: product.id!,
          quantity: value,
          setTo: isCount ? value : undefined,
          unitValue: unitValue.trim() !== "" ? parseFloat(unitValue) || 0 : undefined,
          condition: type === "customer_return" ? condition : undefined,
        }],
        reason: typeLabel(type),
        note: note.trim() || undefined,
        party: party.trim() ? { type: type === "supplier_return" ? "supplier" : "customer", name: party.trim() } : undefined,
        ref: linkedSale ? { type: "sale", id: linkedSale.id! } : linkedPurchase ? { type: "purchase", ids: linkedPurchase.ids } : undefined,
      });
      toast.success(t("opRecorded"), settings ? { action: { label: t("viewDoc"), onClick: () => previewStockDoc(doc as StockDoc, settings, docTypeOf(settings.invoiceFormat || "a4")) } } : undefined);
      onOpenChange(false);
      onDone?.();
    } catch (err: any) {
      lock.current = false;
      toast.error(err?.message || t("qtyRequired"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>{t("opTitle")}</DialogTitle>
        </DialogHeader>
        <div className="grid min-h-0 gap-3 overflow-y-auto sm:grid-cols-2 [&>button]:sm:col-span-2 [&>.grid]:sm:col-span-2 [&>p]:sm:col-span-2">
          {onAddStock && (
            <button
              type="button"
              onClick={onAddStock}
              className="w-full flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3 text-start transition-colors hover:bg-primary/10"
            >
              <PlusCircle className="w-5 h-5 shrink-0 text-primary" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t("addStockTitle")}</span>
                <span className="block text-[11px] text-muted-foreground">{t("addStockSubtitle")}</span>
              </span>
            </button>
          )}
          <div>
            <Label>{t("movementType")}</Label>
            <Select value={type} onValueChange={(v) => { setType(v as StockDocKind); setInvoiceKey(""); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {OP_KINDS.map((op) => (
                  <SelectItem key={op} value={op}>{typeLabel(op)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>{t("product")}</Label>
            <SearchableSelect
              value={pid}
              onChange={setPid}
              options={options.map(({ value: v, label }) => ({ value: v, label }))}
              placeholder={t("selectProduct")}
              searchPlaceholder={t("searchProduct")}
              emptyLabel={t("noProduct")}
            />
            {product && (
              <p className="text-[11px] text-muted-foreground mt-1">
                {t("stock")}: {product.stock} {product.unit || ""}
              </p>
            )}
          </div>
          {withPrice && (
            <div className="sm:col-span-2">
              <Label>{t("linkedInvoice")}</Label>
              <SearchableSelect
                value={invoiceKey}
                onChange={setInvoiceKey}
                options={invoiceOptions}
                placeholder={t("noLinkedInvoice")}
                searchPlaceholder={t("linkedInvoice")}
                emptyLabel={t("noLinkedInvoice")}
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{isCount ? t("countedQty") : t("qtyLabel")}</Label>
              <div className="relative">
                <Input type="number" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="pe-10" />
                <button
                  type="button"
                  onClick={() => setPadQty(true)}
                  title={t("calc")}
                  className="absolute end-1 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                >
                  <Calculator className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <Label>{t("dateLabel")}</Label>
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          {withPrice && (
            <div>
              <Label>{t("unitValueLabel")}</Label>
              <Input type="number" inputMode="decimal" value={unitValue} onChange={(e) => setUnitValue(e.target.value)} />
            </div>
          )}
          {type === "customer_return" && (
            <div>
              <Label>{t("conditionLabel")}</Label>
              <div className="grid grid-cols-2 gap-1.5 mt-1">
                {(["resalable", "damaged"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCondition(c)}
                    className={`h-9 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
                      condition === c
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted-foreground hover:border-primary/40"
                    }`}
                  >
                    {c === "resalable" ? t("resalable") : t("damagedReturn")}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <Label>{t("partyLabel")}</Label>
            <Input value={linkedSale?.customerName || party} onChange={(e) => setParty(e.target.value)} disabled={!!linkedSale} />
          </div>
          <div>
            <Label>{t("notesLabel")}</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <p className="text-[11px] text-muted-foreground">{t("opHint")}</p>
        </div>
        <DialogFooter>
          <div className="grid grid-cols-2 gap-2 w-full">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button variant="hero" onClick={submit} disabled={busy}>{t("save")}</Button>
          </div>
        </DialogFooter>
      </DialogContent>

      <NumberPadDialog
        open={padQty}
        onOpenChange={setPadQty}
        title={isCount ? t("countedQty") : t("qtyLabel")}
        subtitle={product?.name}
        unit={product?.unit || t("unitDefault")}
        value={parseFloat(qty) || 0}
        onConfirm={(v) => setQty(String(v))}
      />
    </Dialog>
  );
}

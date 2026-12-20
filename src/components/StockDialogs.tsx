import { useEffect, useMemo, useState } from "react";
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
import { OPERATION_TYPES, movementActor, writeMovement } from "@/lib/stock";
import { logActivity } from "@/lib/activity";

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
  const [padQty, setPadQty] = useState(false);
  const [padCost, setPadCost] = useState(false);

  const product = options.find((o) => o.value === pid)?.product;
  const supplier = suppliers.find((s) => String(s.id) === supplierId);

  useEffect(() => {
    if (!open) return;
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
    setBusy(true);
    const actor = await movementActor();
    const dateTs = dateToTs(date);
    try {
      await db.transaction("rw", db.products, db.movements, db.purchases, db.settings, async () => {
        const fresh = (await db.products.get(product.id!)) as Product;
        if (!fresh) throw new Error(t("productRequired"));

        // With a supplier the operation becomes a real purchase invoice:
        // sequential number, supplier balance and payment state.
        let invoiceNumber = "";
        if (supplier) {
          const rows = await db.settings.toArray();
          const s = rows[0];
          if (!s?.id) throw new Error(t("productRequired"));
          const next = (s.purchaseSeq || 0) + 1;
          await db.settings.update(s.id, { purchaseSeq: next });
          invoiceNumber = `P-${String(next).padStart(6, "0")}`;
          await db.purchases.add({
            productId: fresh.id!,
            supplierId: supplier.id,
            quantity,
            unitPrice: cost,
            total,
            paid: paidAmount,
            date: dateTs,
            groupId: dateTs,
            invoiceNumber,
            note: note.trim() || undefined,
            remaining,
            paymentMethod: method,
          });
        }

        await writeMovement({
          ...actor,
          product: fresh,
          type: "stock_in",
          quantity,
          unitCost: cost,
          date: dateTs,
          refType: supplier ? "purchase" : "stock",
          reference: invoiceNumber || undefined,
          partyName: supplier?.name,
          note: note.trim() || undefined,
        });

        if (cost > 0) {
          await db.products.update(fresh.id!, {
            firstPurchasePrice: fresh.firstPurchasePrice ?? cost,
            lastPurchasePrice: cost,
          });
        }
      });
      await logActivity("stock_in", `${product.name}: +${quantity}${supplier ? ` — ${supplier.name}` : ""}`);
      toast.success(t("addedStock"));
      onOpenChange(false);
      onDone?.();
    } catch (err: any) {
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
};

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
  const options = useProductOptions();
  const [type, setType] = useState<MovementType>(defaultType);
  const [pid, setPid] = useState("");
  const [qty, setQty] = useState("");
  const [condition, setCondition] = useState<"resalable" | "damaged">("resalable");
  const [party, setParty] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayDateInput());
  const [busy, setBusy] = useState(false);
  const [padQty, setPadQty] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(defaultType);
    setPid(productId ? String(productId) : "");
    setQty("");
    setCondition("resalable");
    setParty("");
    setReference("");
    setNote("");
    setDate(todayDateInput());
  }, [open, productId]);

  const product = options.find((o) => o.value === pid)?.product;
  const isCount = type === "adjustment" || type === "inventory";
  const value = parseFloat(qty) || 0;

  const submit = async () => {
    if (!product) {
      toast.error(t("productRequired"));
      return;
    }
    if (!isCount && value <= 0) {
      toast.error(t("qtyRequired"));
      return;
    }
    if (isCount && (qty.trim() === "" || value < 0)) {
      toast.error(t("qtyRequired"));
      return;
    }
    setBusy(true);
    const actor = await movementActor();
    try {
      await db.transaction("rw", db.products, db.movements, async () => {
        const fresh = (await db.products.get(product.id!)) as Product;
        if (!fresh) throw new Error(t("productRequired"));
        const base = {
          ...actor,
          product: fresh,
          type,
          date: dateToTs(date),
          refType: "stock" as const,
          reference: reference.trim() || undefined,
          partyName: party.trim() || undefined,
          note: note.trim() || undefined,
        };
        if (isCount) {
          const target = Math.max(0, value);
          await writeMovement({
            ...base,
            setTo: target,
            quantity: Math.abs(target - fresh.stock),
            note: [note.trim(), `${fresh.stock} → ${target}`].filter(Boolean).join(" — "),
          });
        } else if (type === "customer_return" && condition === "damaged") {
          // Returned but unusable: recorded, never added to available stock.
          await writeMovement({
            ...base,
            quantity: value,
            delta: 0,
            note: [note.trim(), t("damagedReturn")].filter(Boolean).join(" — "),
          });
        } else {
          if (value > fresh.stock && type !== "customer_return") {
            throw new Error(t("insufficient", { stock: fresh.stock }));
          }
          await writeMovement({ ...base, quantity: value });
        }
      });
      await logActivity("stock_operation", `${product.name}: ${type} ${isCount ? `→ ${value}` : value}`);
      toast.success(t("opRecorded"));
      onOpenChange(false);
      onDone?.();
    } catch (err: any) {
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
            <Select value={type} onValueChange={(v) => setType(v as MovementType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {[...OPERATION_TYPES, "adjustment", "inventory"].map((op) => (
                  <SelectItem key={op} value={op}>{t(OP_LABEL[op])}</SelectItem>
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
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{isCount ? t("countedQty") : t("qtyLabel")}</Label>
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
              <Label>{t("dateLabel")}</Label>
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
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
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>{t("partyLabel")}</Label>
              <Input value={party} onChange={(e) => setParty(e.target.value)} />
            </div>
            <div>
              <Label>{t("referenceLabel")}</Label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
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

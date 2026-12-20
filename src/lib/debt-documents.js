import { db, ensureSettings } from "@/lib/db";
import { printSaleDoc, printPurchaseDoc } from "@/lib/invoice";

// Read saved records only. Previewing never reserves a reference or writes a record.
export async function openDebtInvoice(debt, docType, supplierFallback) {
  if (debt.kind === "sale") {
    const sale = await db.sales.get(debt.ids[0]);
    if (!sale) return false;
    printSaleDoc(sale, await ensureSettings(), docType);
    return true;
  }
  const lines = (await db.purchases.bulkGet(debt.ids)).filter(Boolean);
  if (!lines.length) return false;
  const first = lines[0];
  const [supplier, products, settings] = await Promise.all([
    first.supplierId == null ? undefined : db.suppliers.get(first.supplierId),
    db.products.bulkGet(lines.map((line) => line.productId)),
    ensureSettings(),
  ]);
  printPurchaseDoc({
    id: first.groupId ?? first.id,
    invoiceNumber: first.invoiceNumber,
    date: first.date,
    supplierName: supplier?.name || debt.name || supplierFallback,
    total: lines.reduce((sum, line) => sum + line.total, 0),
    paid: lines.reduce((sum, line) => sum + line.paid, 0),
    note: first.note,
    paymentMethod: first.paymentMethod,
    items: lines.map((line, index) => ({ productId: line.productId, productName: products[index]?.name || `#${line.productId}`, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.total })),
  }, settings, docType);
  return true;
}
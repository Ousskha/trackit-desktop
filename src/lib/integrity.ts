import { db } from "./db";
import { getFormatLanguage } from "./format";

const blocked = (what: "product" | "customer" | "supplier", n: number, op: "sale" | "purchase") => {
  const l = getFormatLanguage();
  const w = { product: ["المنتج", "le produit", "the product"], customer: ["الزبون", "le client", "the customer"], supplier: ["المورد", "le fournisseur", "the supplier"] }[what];
  const o = { sale: ["عملية بيع", "vente(s)", "sale(s)"], purchase: ["عملية شراء", "achat(s)", "purchase(s)"] }[op];
  return l === "fr" ? `Impossible de supprimer ${w[1]} : lié à ${n} ${o[1]}` : l === "en" ? `Cannot delete ${w[2]}: linked to ${n} ${o[2]}` : `لا يمكن حذف ${w[0]}: مرتبط بـ ${n} ${o[0]}`;
};

/**
 * Referential integrity checks — prevent deletion of entities that are
 * referenced by historical transactions, preserving audit/data trails.
 */

/**
 * Check if a product can be safely deleted.
 * Blocks deletion if the product is referenced by any sale or purchase.
 */
export async function canDeleteProduct(productId: number): Promise<{ ok: boolean; reason?: string }> {
  const purchaseCount = await db.purchases.where("productId").equals(productId).count();
  if (purchaseCount > 0) {
    return { ok: false, reason: blocked("product", purchaseCount, "purchase") };
  }
  // sales.items is not indexed by productId — scan
  const sales = await db.sales.toArray();
  const saleCount = sales.filter((s) => s.items.some((i) => i.productId === productId)).length;
  if (saleCount > 0) {
    return { ok: false, reason: blocked("product", saleCount, "sale") };
  }
  return { ok: true };
}

/**
 * Check if a customer can be safely deleted.
 * Blocks deletion if the customer is referenced by any sale.
 */
export async function canDeleteCustomer(customerId: number): Promise<{ ok: boolean; reason?: string }> {
  const saleCount = await db.sales.where("customerId").equals(customerId).count();
  if (saleCount > 0) {
    return { ok: false, reason: blocked("customer", saleCount, "sale") };
  }
  return { ok: true };
}

/**
 * Check if a supplier can be safely deleted.
 * Blocks deletion if the supplier is referenced by any purchase.
 */
export async function canDeleteSupplier(supplierId: number): Promise<{ ok: boolean; reason?: string }> {
  const purchaseCount = await db.purchases.where("supplierId").equals(supplierId).count();
  if (purchaseCount > 0) {
    return { ok: false, reason: blocked("supplier", purchaseCount, "purchase") };
  }
  return { ok: true };
}

import { db, type MovementType, type Product, type StockMovement } from "./db";
import { currentUser } from "./auth";

/**
 * Single source of truth for how each movement type affects stock.
 * Positive = adds units, negative = removes units.
 */
export const MOVEMENT_DIRECTION: Record<MovementType, 1 | -1> = {
  stock_in: 1,
  purchase: 1,
  customer_return: 1,
  stock_out: -1,
  sale: -1,
  supplier_return: -1,
  damaged: -1,
  expired: -1,
  lost: -1,
  adjustment: 1,
  inventory: 1,
};

/** Movement types offered in the stock ledger filter (in display order). */
export const MOVEMENT_TYPES: MovementType[] = [
  "stock_in",
  "purchase",
  "sale",
  "customer_return",
  "supplier_return",
  "damaged",
  "expired",
  "lost",
  "adjustment",
  "inventory",
  "stock_out",
];

export function movementDirection(type: MovementType): 1 | -1 {
  return MOVEMENT_DIRECTION[type] ?? 1;
}

/** Types the user may pick in the "stock operation" dialog. */
export const OPERATION_TYPES: MovementType[] = [
  "customer_return",
  "supplier_return",
  "damaged",
  "expired",
  "lost",
];

export async function movementActor(): Promise<{ userId?: number; userName?: string }> {
  try {
    const user = await currentUser();
    return { userId: user?.id, userName: user?.name };
  } catch {
    return {};
  }
}

export type MovementInput = Omit<
  StockMovement,
  "id" | "stockBefore" | "stockAfter" | "productName" | "productId" | "quantity"
> & {
  product: Product;
  /** Units moved (positive). Ignored when `delta` or `setTo` is given. */
  quantity?: number;
  /** Signed change applied to stock. Defaults to the type's direction × quantity. */
  delta?: number;
  /** Physical count correction: set stock to this exact value. */
  setTo?: number;
};

/**
 * Applies a stock change and writes the matching ledger row.
 * Must be called inside a Dexie transaction that includes `products` and `movements`.
 */
export async function writeMovement(input: MovementInput): Promise<number> {
  const { product, delta, setTo, quantity = 0, type, ...rest } = input;
  const before = product.stock;
  const change = setTo !== undefined ? setTo - before : delta ?? movementDirection(type) * quantity;
  const after = Math.round((before + change) * 1000) / 1000;
  if (after < 0) {
    throw new Error(`${product.name}: insufficient stock (${before})`);
  }
  await db.products.update(product.id!, { stock: after });
  return db.movements.add({
    ...rest,
    productId: product.id!,
    productName: product.name,
    type,
    quantity: Math.abs(change) || quantity,
    stockBefore: before,
    stockAfter: after,
  });
}

/** Standalone version for dialogs (opens its own atomic transaction). */
export async function applyStockChange(input: MovementInput): Promise<number> {
  const actor = await movementActor();
  return db.transaction("rw", db.products, db.movements, async () => {
    const fresh = await db.products.get(input.product.id!);
    if (!fresh) throw new Error("Product not found");
    return writeMovement({ ...input, product: fresh, ...actor });
  });
}

/** Quantity of a product that may still be sold in the given cart. */
export function remainingSellable(product: Product, inCart = 0): number {
  return Math.max(0, product.stock - inCart);
}

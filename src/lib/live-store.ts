/**
 * Shared live data (products, settings, categories).
 *
 * Every page used to run its own `useLiveQuery(() => db.products.toArray())`.
 * With a few thousand products carrying photos that meant: the whole table
 * (images included) was read again on every page change, and re-read by every
 * mounted subscriber after every single sale. Here ONE Dexie subscription per
 * table feeds all components, and the last value is kept in memory, so
 * navigating between pages shows data instantly with no new database read.
 */
import { useSyncExternalStore } from "react";
import { liveQuery, type Subscription } from "dexie";
import { logAppError } from "./nav-guard";
import { db, type Category, type Product, type Settings } from "./db";

function createLiveStore<T>(query: () => T | Promise<T>) {
  let value: T | undefined;
  let sub: Subscription | null = null;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  let retries = 0;
  const start = () => {
    if (sub) return;
    sub = liveQuery(query).subscribe({
      next: (v) => {
        retries = 0;
        value = v;
        listeners.forEach((l) => l());
      },
      error: (e) => {
        // A failed query used to end the subscription for good (page stuck on stale/empty
        // data until the app was restarted). Log it and re-subscribe with backoff.
        console.error("[live-store]", e?.name, e?.message);
        logAppError("live-store", `${e?.name}: ${e?.message}`);
        sub = null;
        if (listeners.size && retries < 8) {
          const wait = Math.min(15_000, 300 * 2 ** retries++);
          setTimeout(() => { if (listeners.size) start(); }, wait);
        }
      },
    });
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (stopTimer) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      start();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          // keep the subscription alive briefly: page switches unmount then mount again
          stopTimer = setTimeout(() => {
            sub?.unsubscribe();
            sub = null;
            stopTimer = null;
          }, 30_000);
        }
      };
    },
    get: () => value,
  };
}

const productsStore = createLiveStore<Product[]>(() => db.products.toArray());
const categoriesStore = createLiveStore<Category[]>(() => db.categories.toArray());
// Read-only on purpose: a liveQuery must never write (Dexie throws ReadOnlyError and the
// subscription dies). Missing defaults are merged in memory; ensureSettings() (called at
// startup by LanguageProvider) persists them, which re-triggers this query.
const SETTING_DEFAULTS: Partial<Settings> = { invoiceFormat: "a4", language: "ar", lowStockThreshold: 5, soundAlerts: true, tileSize: "medium", saleSeq: 0, purchaseSeq: 0, paymentSeq: 0, loanSeq: 0, loanPaySeq: 0 };
const settingsStore = createLiveStore<Settings | undefined>(async () => {
  const s = (await db.settings.toArray())[0];
  if (!s) return undefined;
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) } as Settings;
});

/** All products (undefined until the first read). */
export function useProductsRaw() {
  return useSyncExternalStore(productsStore.subscribe, productsStore.get, () => undefined);
}
const EMPTY: never[] = [];
export function useProducts(): Product[] {
  return useProductsRaw() ?? (EMPTY as Product[]);
}
export function useCategoryRows(): Category[] {
  return useSyncExternalStore(categoriesStore.subscribe, categoriesStore.get, () => undefined) ?? (EMPTY as Category[]);
}
/** App settings (undefined until the first read). */
export function useSettings(): Settings | undefined {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => undefined);
}

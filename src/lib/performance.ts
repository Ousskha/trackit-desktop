/**
 * Trackit Performance Utilities
 *
 * Provides memoization, pagination, virtualization, and debounce helpers
 * to keep the app responsive under heavy data loads.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Memoized callback that only changes when deps change.
 * Use for event handlers passed to memoized children.
 */
export function useEventCallback<T extends (...args: any[]) => any>(
  fn: T,
  deps: any[]
): T {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: any[]) => ref.current(...args), deps) as T;
}

/**
 * Paginated array: returns only the current page of items.
 * Use for large lists (sales, purchases, products, customers, suppliers).
 */
export function usePagination<T>(items: T[], pageSize = 50) {
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  // Clamp the page when the filtered list shrinks (e.g. after a search),
  // otherwise the user lands on an empty page beyond the end.
  const safePage = Math.min(page, totalPages - 1);
  const start = safePage * pageSize;
  const pageItems = useMemo(() => items.slice(start, start + pageSize), [
    items,
    start,
    pageSize,
  ]);

  const next = useCallback(() => setPage((p) => Math.min(p + 1, totalPages - 1)), [totalPages]);
  const prev = useCallback(() => setPage((p) => Math.max(p - 1, 0)), []);
  const goTo = useCallback(
    (p: number) => setPage(Math.max(0, Math.min(p, totalPages - 1))),
    [totalPages],
  );

  return {
    pageItems,
    page: safePage,
    totalPages,
    pageSize,
    total: items.length,
    hasNext: safePage < totalPages - 1,
    hasPrev: safePage > 0,
    next,
    prev,
    goTo,
    setPage,
  };
}

/**
 * Debounce a value with a configurable delay.
 * Default 150ms for instant-feeling search.
 */
export function useDebouncedValue<T>(value: T, delay = 150): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/**
 * Throttle a function call to at most once per `delay` ms.
 */
export function useThrottle<T extends (...args: any[]) => any>(
  fn: T,
  delay: number
): T {
  const lastRun = useRef(0);
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: any[]) => {
    const now = Date.now();
    if (now - lastRun.current >= delay) {
      lastRun.current = now;
      ref.current(...args);
    }
  }, [delay]) as T;
}

/**
 * Run a callback during idle periods using requestIdleCallback.
 * Falls back to setTimeout(0) if not supported.
 */
export function useIdleCallback(fn: () => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  }, [fn]);
  useEffect(() => {
    const handle = (() => {
      if (typeof requestIdleCallback !== "undefined") {
        return requestIdleCallback(() => ref.current());
      }
      return setTimeout(() => ref.current(), 0);
    })();
    return () => {
      if (typeof cancelIdleCallback !== "undefined") {
        cancelIdleCallback(handle);
      } else {
        clearTimeout(handle);
      }
    };
  }, []);
}

/**
 * Simple in-memory cache with TTL.
 * Use for caching query results that don't change often.
 */
export class TtlCache<K, V> {
  private map = new Map<K, { value: V; expiry: number }>();
  constructor(private ttlMs: number) {}
  get(key: K): V | null {
    const entry = this.map.get(key);
    if (!entry || entry.expiry < Date.now()) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }
  set(key: K, value: V) {
    this.map.set(key, { value, expiry: Date.now() + this.ttlMs });
  }
  delete(key: K) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
  size() {
    return this.map.size;
  }
}

/**
 * Global cache instance for query results (5 minute TTL).
 */
export const queryCache = new TtlCache<string, any>(300_000);

/**
 * Measure a function's execution time and log it.
 * Use in development to identify slow operations.
 */
export function measure<T>(name: string, fn: () => T): T {
  const start = performance.now();
  const result = fn();
  const end = performance.now();
  if (end - start > 16) {
    // Only log if slower than one frame
    console.debug(`[perf] ${name}: ${(end - start).toFixed(2)}ms`);
  }
  return result;
}

export function measureAsync<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  return fn().then((result) => {
    const end = performance.now();
    if (end - start > 50) {
      console.debug(`[perf async] ${name}: ${(end - start).toFixed(2)}ms`);
    }
    return result;
  });
}
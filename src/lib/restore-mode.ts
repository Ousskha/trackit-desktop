/**
 * Global restore-mode state — completely decoupled from React's component tree.
 *
 * When restore mode is active, AppLayout unmounts ALL page components (which
 * tears down their `useLiveQuery` subscriptions). This prevents the massive
 * reactive chaos that occurs when restoreBackup clears and bulk-inserts data
 * while dozens of live query observers are still attached.
 */
let _active = false;
const listeners = new Set<(active: boolean) => void>();

export function isRestoreMode(): boolean {
  return _active;
}

export function setRestoreMode(active: boolean): void {
  _active = active;
  listeners.forEach((l) => l(active));
}

export function subscribeRestoreMode(cb: (active: boolean) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

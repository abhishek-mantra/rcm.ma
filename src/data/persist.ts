import { useSyncExternalStore } from "react";

/**
 * persist.ts: tiny localStorage-backed external store used by every new data-layer module.
 *
 *   const s = createStore("rcm_ma_x_v1", () => defaultValue);
 *   s.get() / s.set(v) / s.update(fn) / s.use() (React hook) / s.reset()
 *
 * Writes go to localStorage; a `storage` event listener keeps other tabs live (they reload the value and notify
 * their subscribers without writing back). Every store registers its reset with the demo-reset registry
 * (`runDemoResets()`), which `resetDemo()` / `resetAllDemoData()` call.
 */
export interface Store<T> {
  key: string;
  get(): T;
  set(v: T): void;
  update(fn: (v: T) => T): void;
  subscribe(l: () => void): () => void;
  /** React hook returning the current value (stable reference between changes). */
  use(): T;
  /** Back to the default value (also persisted). */
  reset(): void;
}

const resets = new Set<() => void>();
/** Register something to run when the demo data is reset. Returns an unregister function. */
export function onDemoReset(fn: () => void) {
  resets.add(fn);
  return () => resets.delete(fn);
}
/** Run every registered reset (stores, logs, caches). */
export function runDemoResets() {
  resets.forEach((fn) => {
    try {
      fn();
    } catch {
      /* one failing reset must not block the others */
    }
  });
}

export function createStore<T>(key: string, init: () => T, opts: { revive?: (raw: unknown) => T } = {}): Store<T> {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        return opts.revive ? opts.revive(parsed) : (parsed as T);
      }
    } catch {
      /* fall through to default */
    }
    return init();
  };
  let state = read();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const write = () => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* storage unavailable or full: still works for this session */
    }
  };
  const store: Store<T> = {
    key,
    get: () => state,
    set(v) {
      state = v;
      write();
      notify();
    },
    update(fn) {
      store.set(fn(state));
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    use: () => useSyncExternalStore(store.subscribe, store.get),
    reset() {
      store.set(init());
    },
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key && e.key !== null) return;
      state = read();
      notify();
    });
  }
  onDemoReset(() => store.reset());
  return store;
}

let seq = 0;
/** Short unique id with a prefix, e.g. uid("rule") -> "rule-lq3k2-1". */
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}-${seq++}`;

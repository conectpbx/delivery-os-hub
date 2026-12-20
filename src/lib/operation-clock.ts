import type { TripState } from "./trip-tracker";

type Snapshot = { now: Date | null; active: TripState | null };
const empty: Snapshot = { now: null, active: null };
export const emptyOperationClock = () => empty;
const stores = new Map<string, ReturnType<typeof createOperationClock>>();

/** One timer/storage reader for all indicators belonging to the same account. */
export function createOperationClock(userId: string) {
  let snapshot = empty;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;
  const update = () => {
    if (document.visibilityState === "hidden") return;
    let active: TripState | null = null;
    try {
      const raw = JSON.parse(localStorage.getItem(`deliveryos.trip:${userId}`) ?? "null");
      if (raw?.startedAt && (raw.active || raw.pendingSave)) active = { ...raw, last: null };
    } catch {
      /* A malformed local draft must not prevent remote time calculation. */
    }
    snapshot = { now: new Date(), active };
    listeners.forEach((listener) => listener());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === `deliveryos.trip:${userId}`) update();
  };
  const store = {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      if (listeners.size === 1) {
        stores.set(userId, store);
        timer = setInterval(update, 15_000);
        window.addEventListener("deliveryos:trip-changed", update);
        window.addEventListener("storage", onStorage);
        window.addEventListener("focus", update);
        document.addEventListener("visibilitychange", update);
        update();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        clearInterval(timer);
        timer = undefined;
        window.removeEventListener("deliveryos:trip-changed", update);
        window.removeEventListener("storage", onStorage);
        window.removeEventListener("focus", update);
        document.removeEventListener("visibilitychange", update);
        snapshot = empty;
        queueMicrotask(() => {
          if (!listeners.size && stores.get(userId) === store) stores.delete(userId);
        });
      };
    },
  };
  return store;
}

export function sharedOperationClock(userId: string) {
  let store = stores.get(userId);
  if (!store) {
    store = createOperationClock(userId);
    stores.set(userId, store);
  }
  return store;
}

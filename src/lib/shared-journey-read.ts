/** Deduplicate concurrent reads per account without letting one observer cancel another. */
export function createSharedJourneyReader<T>(load: (userId: string) => Promise<T>) {
  const pending = new Map<string, Promise<T>>();
  return {
    invalidate: (userId: string) => pending.delete(userId),
    read(userId: string, signal?: AbortSignal): Promise<T> {
      if (signal?.aborted) return Promise.reject(signal.reason);
      let request = pending.get(userId);
      if (!request) {
        request = Promise.resolve().then(() => load(userId));
        pending.set(userId, request);
        const current = request;
        const clear = () => {
          if (pending.get(userId) === current) pending.delete(userId);
        };
        void request.then(clear, clear);
      }
      if (!signal) return request;
      return new Promise<T>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        void request.then(
          (value) => {
            signal.removeEventListener("abort", abort);
            resolve(value);
          },
          (error: unknown) => {
            signal.removeEventListener("abort", abort);
            reject(error);
          },
        );
      });
    },
  };
}

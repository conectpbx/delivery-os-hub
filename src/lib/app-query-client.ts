import { QueryClient } from "@tanstack/react-query";

/** SSR clients belong to a single request; GC timers would retain them for days. */
export function createAppQueryClient(browser = typeof window !== "undefined") {
  return new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: browser ? 1000 * 60 * 60 * 24 * 7 : Infinity,
        staleTime: 1000 * 30,
        retry: 1,
      },
    },
  });
}

import { RouteLoading } from "./components/RouteLoading";
import { createAppQueryClient } from "./lib/app-query-client";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { setupQueryPersistence } from "./lib/query-persist";
import { installChunkReloadRecovery } from "./lib/chunk-reload";

export const getRouter = () => {
  const queryClient = createAppQueryClient();

  setupQueryPersistence(queryClient);
  installChunkReloadRecovery();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPendingComponent: RouteLoading,
    defaultPendingMs: 250,
    defaultPendingMinMs: 300,
    defaultPreloadStaleTime: 0,
  });

  return router;
};

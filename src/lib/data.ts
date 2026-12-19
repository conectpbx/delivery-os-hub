import { useCallback, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { enqueueInsert, isOffline } from "@/lib/offline-queue";

// Cliente sem tipagem de schema para tabelas acessadas de forma dinâmica.
const db = supabase as unknown as SupabaseClient;

export type Delivery = {
  id: string;
  app_name: string;
  earnings: number;
  tip: number;
  distance_km: number;
  duration_min: number;
  payment_method: PaymentMethod;
  idle_min: number;
  pickup_address: string | null;
  dropoff_address: string | null;
  lat: number | null;
  lng: number | null;
  occurred_at: string;
  status?: "em_rota" | "concluida";
  stops?: DeliveryStop[];
};

export type DeliveryStop = {
  kind: "coleta" | "entrega";
  address: string;
  lat: number | null;
  lng: number | null;
  recorded_at?: string;
  /** Timestamp (ms) da captura do ponto — permite calcular duração/tempo parado automaticamente. */
  capturedAt?: number;
};

export type PaymentMethod = "credito" | "pix" | "dinheiro";

export type Fueling = {
  id: string;
  liters: number;
  price_per_liter: number;
  total: number;
  odometer: number | null;
  station: string | null;
  occurred_at: string;
};

export type Maintenance = {
  id: string;
  service_type: string;
  description: string | null;
  cost: number;
  odometer: number | null;
  performed_at: string;
  next_due_date: string | null;
  next_due_km: number | null;
  status: string;
};

export type Expense = {
  id: string;
  category: string;
  description: string | null;
  amount: number;
  occurred_at: string;
  allocation_method?: "immediate" | "monthly";
};

export type Goal = {
  id: string;
  month: string;
  revenue_target: number;
  profit_target: number;
  deliveries_target: number;
};

export type App = {
  id: string;
  name: string;
  color: string | null;
  fee_percent: number;
  created_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  vehicle: string | null;
  fuel_efficiency: number | null;
  daily_goal: number | null;
  monthly_goal: number | null;
};

function useList<T>(key: string, table: string, orderCol: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const channel = supabase
      .channel(`${table}-live`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => void queryClient.invalidateQueries({ queryKey: [key] }),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [key, queryClient, table]);

  return useQuery({
    queryKey: [key],
    queryFn: async () => {
      const { data, error } = await db
        .from(table)
        .select("*")
        .order(orderCol, { ascending: false });
      if (error) throw error;
      return (data ?? []) as T[];
    },
  });
}

export const useDeliveries = () => useList<Delivery>("deliveries", "deliveries", "occurred_at");
export const useFuelings = () => useList<Fueling>("fuelings", "fuelings", "occurred_at");
export const useMaintenances = () =>
  useList<Maintenance>("maintenances", "maintenances", "performed_at");
export const useExpenses = () => useList<Expense>("expenses", "expenses", "occurred_at");
export const useGoals = () => useList<Goal>("goals", "goals", "month");
export const useApps = () => useList<App>("apps", "apps", "name");

export const useInsertApp = () => useInsert<{ name: string; fee_percent: number }>("apps", "apps");

export function useUpdate<T extends Record<string, unknown>>(table: string, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id: string; values: T }) => {
      const { error } = await db
        .from(table)
        .update(values as never)
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export const useUpdateApp = () => useUpdate<{ fee_percent: number }>("apps", "apps");

export function useProfile(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    const channel = supabase
      .channel("profile-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => void queryClient.invalidateQueries({ queryKey: ["profile"] }),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, queryClient]);

  return useQuery({
    queryKey: ["profile"],
    enabled,
    queryFn: async () => {
      const { data, error } = await db.from("profiles").select("*").maybeSingle();
      if (error) throw error;
      return data as Profile | null;
    },
  });
}

/** Insere uma linha e devolve o registro completo (id/occurred_at gerados pelo banco). */
async function insertOne(
  table: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { data, error } = await db.from(table).insert(values).select("*").single();
  if (error) throw error;
  return data as Record<string, unknown>;
}

/**
 * Inserção otimista: o registro aparece na lista imediatamente (UX ágil no celular),
 * o INSERT acontece em paralelo e só invalidamos o cache quando algo diverge do previsto.
 */
export function useInsert<T extends Record<string, unknown>>(table: string, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: T) => {
      // getSession lê o token localmente — evita o round-trip network de getUser() a cada toque.
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session?.user) throw new Error("Sessão expirada. Entre novamente para salvar.");
      const payload = { ...values, user_id: auth.session.user.id };

      if (isOffline()) {
        const queued = await enqueueInsert(table, key, payload, auth.session.user.id);
        return { id: queued.id, occurred_at: queued.createdAt, ...payload };
      }

      return insertOne(table, payload);
    },
    onMutate: async (values: T) => {
      await qc.cancelQueries({ queryKey: [key] });
      const previous = qc.getQueryData<Record<string, unknown>[]>([key]);
      const draft = {
        ...values,
        id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        occurred_at: new Date().toISOString(),
      };
      qc.setQueryData<Record<string, unknown>[]>([key], (old = []) => [draft, ...old]);
      return { previous, draftId: draft.id };
    },
    onError: (_err, _values, ctx) => {
      if (ctx?.previous) qc.setQueryData([key], ctx.previous);
    },
    onSuccess: (created, _values, ctx) => {
      const sameShape =
        !!ctx &&
        created["id"] === ctx.draftId; // offline: já usamos o rascunho como registro final
      qc.setQueryData<Record<string, unknown>[]>([key], (old = []) =>
        old.map((item) => (item["id"] === ctx?.draftId ? created : item)),
      );
      // Sem round-trip extra: os dados reais já chegaram pelo INSERT ... RETURNING e pela
      // assinatura realtime da tabela. Só revalidamos se o servidor divergiu do rascunho.
      if (!sameShape) void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

/**
 * Forma mais ágil de registrar várias entregas de uma vez: um único INSERT em lote
 * (batch) com RETURNING, atualização otimista da lista e falha revertida automaticamente.
 */
export function useInsertMany<T extends Record<string, unknown>>(table: string, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rows: T[]) => {
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session?.user) throw new Error("Sessão expirada. Entre novamente para salvar.");
      const userId = auth.session.user.id;
      const payloads = rows.map((values) => ({ ...values, user_id: userId }));

      if (isOffline()) {
        const queued = await Promise.all(
          payloads.map((payload) => enqueueInsert(table, key, payload, userId)),
        );
        return queued.map((q) => ({ id: q.id, occurred_at: q.createdAt, ...q.values }));
      }

      const { data, error } = await db.from(table).insert(payloads).select("*");
      if (error) throw error;
      return (data ?? []) as Record<string, unknown>[];
    },
    onMutate: async (rows: T[]) => {
      await qc.cancelQueries({ queryKey: [key] });
      const previous = qc.getQueryData<Record<string, unknown>[]>([key]);
      const stamp = Date.now();
      const drafts = rows.map((values, i) => ({
        ...values,
        id: `pending-${stamp}-${i}-${Math.random().toString(36).slice(2, 8)}`,
        occurred_at: new Date(stamp + i).toISOString(),
      }));
      qc.setQueryData<Record<string, unknown>[]>([key], (old = []) => [...drafts, ...old]);
      return { previous, draftIds: drafts.map((d) => d.id) };
    },
    onError: (_err, _rows, ctx) => {
      if (ctx?.previous) qc.setQueryData([key], ctx.previous);
    },
    onSuccess: (created, _rows, ctx) => {
      const byDraft = new Map<string, Record<string, unknown>>();
      (ctx?.draftIds ?? []).forEach((id, i) => {
        if (created[i]) byDraft.set(id, created[i]);
      });
      qc.setQueryData<Record<string, unknown>[]>([key], (old = []) =>
        old.map((item) => byDraft.get(item["id"] as string) ?? item),
      );
      void qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

/**
 * Atualiza uma linha refletindo na lista imediatamente (sem esperar o round-trip nem
 * a revalidação) — usado ao concluir rotas em andamento durante o turno.
 */
export function useUpdateOptimistic<T extends Record<string, unknown>>(
  table: string,
  key: string,
) {
  const qc = useQueryClient();
  const base = useUpdate<T>(table, key);
  const update = useCallback(
    async ({ id, values }: { id: string; values: T }) => {
      await qc.cancelQueries({ queryKey: [key] });
      const previous = qc.getQueryData<Record<string, unknown>[]>([key]);
      qc.setQueryData<Record<string, unknown>[]>([key], (old = []) =>
        old.map((item) => (item["id"] === id ? { ...item, ...values } : item)),
      );
      try {
        await base.mutateAsync({ id, values });
      } catch (err) {
        if (previous) qc.setQueryData([key], previous);
        throw err;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, qc, base.mutateAsync],
  );
  return { update, isPending: base.isPending, reset: base.reset };
}

export function useRemove(table: string, key: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from(table).delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async (_data, removedId) => {
      qc.setQueryData([key], (old: unknown) =>
        ((old as Record<string, unknown>[] | undefined) ?? []).filter(
          (item) => item["id"] !== removedId,
        ),
      );
      await qc.invalidateQueries({ queryKey: [key] });
    },
  });
}

export function useUpsertProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Partial<Profile>) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Sessão expirada");
      const { error } = await db
        .from("profiles")
        .upsert({ ...values, id: auth.user.id })
        .eq("id", auth.user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

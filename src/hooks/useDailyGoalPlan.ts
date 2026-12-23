import { useMemo } from "react";
import { adaptiveDailyRevenueGoal } from "@/lib/metrics";
import { useCalendarNow } from "@/hooks/useCalendarNow";
import { isCountable } from "@/lib/countable";
import { parseDateValue } from "@/lib/format";
import { useDeliveries, useGoals, useProfile } from "@/lib/data";

/** Data civil (AAAA-MM-DD) do instante no fuso do negócio. */
function dayKey(value: string | Date) {
  const instant = value instanceof Date ? value : parseDateValue(value);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/**
 * Plano de meta diária compartilhado entre as telas de Metas e Entregas.
 * Reaproveita o cache do React Query (mesmas chaves de useDeliveries/
 * useGoals/useProfile), então montar este hook na tela de entregas não
 * gera requisições adicionais quando os dados já estão em cache.
 */
export function useDailyGoalPlan() {
  const now = useCalendarNow();
  const goals = useGoals();
  const deliveries = useDeliveries();
  const profile = useProfile();

  const plan = useMemo(
    () =>
      adaptiveDailyRevenueGoal({
        deliveries: deliveries.data ?? [],
        goals: goals.data ?? [],
        profile: profile.data,
        date: now,
      }),
    [deliveries.data, goals.data, profile.data, now],
  );

  /** Receita acumulada hoje (exclui canceladas — regra isCountable). */
  const todayRevenue = useMemo(() => {
    const key = dayKey(now);
    let total = 0;
    for (const delivery of deliveries.data ?? []) {
      if (!isCountable(delivery)) continue;
      if (dayKey(delivery.occurred_at) !== key) continue;
      total += Number(delivery.earnings ?? 0) + Number(delivery.tip ?? 0);
    }
    return total;
  }, [deliveries.data, now]);

  return { now, plan, todayRevenue };
}

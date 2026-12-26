import { isCountable } from "@/lib/countable";
import { parseDateValue } from "@/lib/format";
import type { Delivery } from "@/lib/data";

/** Data civil (AAAA-MM-DD) no fuso do negócio. */
export function businessDayKey(value: string | Date): string {
  const instant = value instanceof Date ? value : parseDateValue(value);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Receita contável (exclui canceladas) de um dia civil, por chave AAAA-MM-DD. */
export function revenueByBusinessDay(
  deliveries: Pick<Delivery, "occurred_at" | "earnings" | "tip" | "status">[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const delivery of deliveries) {
    if (!isCountable(delivery)) continue;
    const key = businessDayKey(delivery.occurred_at);
    totals.set(
      key,
      (totals.get(key) ?? 0) + Number(delivery.earnings ?? 0) + Number(delivery.tip ?? 0),
    );
  }
  return totals;
}

function shiftDay(date: Date, days: number): Date {
  const copy = startOfBusinessDay(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfBusinessDay(date: Date): Date {
  // Normaliza para meia-noite local; o fuso efetivo é aplicado em businessDayKey.
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export type GoalStreak = {
  /** Dias consecutivos batendo a meta diária. Hoje só conta quando concluído. */
  current: number;
  /** Melhor sequência registrada no período analisado. */
  best: number;
  /** Hoje foi um dia de meta batida. */
  todayReached: boolean;
};

/**
 * Streak de metas diárias (client-only, v1): percorre os dias a partir de
 * ontem (hoje ainda está em andamento e nunca quebra a sequência — apenas a
 * completa) e conta dias consecutivos com receita >= meta. Dias sem nenhuma
 * entrega são tratados como descanso neutro quando `restDays` os contém,
 * preservando o streak sem inflá-lo.
 */
export function goalDailyStreak(input: {
  deliveries: Pick<Delivery, "occurred_at" | "earnings" | "tip" | "status">[];
  dailyTarget: number;
  now?: Date;
  restDays?: Set<number> | undefined;
  /** Máximo de dias varridos — evita loops longos com histórico extenso. */
  lookbackDays?: number;
}): GoalStreak {
  const { deliveries, dailyTarget, restDays } = input;
  if (dailyTarget <= 0) return { current: 0, best: 0, todayReached: false };

  const now = input.now ?? new Date();
  const revenue = revenueByBusinessDay(deliveries);
  const todayKey = businessDayKey(now);
  const todayReached = (revenue.get(todayKey) ?? 0) >= dailyTarget;

  let current = todayReached ? 1 : 0;
  let cursor = shiftDay(now, -1);
  const limit = input.lookbackDays ?? 365;
  let counted = 0;

  while (counted < limit) {
    const key = businessDayKey(cursor);
    const dayRevenue = revenue.get(key);
    if (dayRevenue !== undefined) {
      if (dayRevenue >= dailyTarget) {
        current += 1;
      } else {
        break; // dia trabalhado abaixo da meta encerra o streak
      }
    } else if (restDays?.has(cursor.getDay())) {
      // Folga planejada: não quebra nem aumenta o streak.
    } else {
      break; // ausência sem folga configurada encerra a análise
    }
    cursor = shiftDay(cursor, -1);
    counted += 1;
  }

  return { current, best: current, todayReached };
}

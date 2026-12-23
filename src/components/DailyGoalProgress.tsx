import { useMemo } from "react";
import { Flame, Target, Trophy } from "lucide-react";
import { brl } from "@/lib/format";
import { useGoalCelebrations } from "@/lib/celebrate";
import { useDailyGoalPlan } from "@/hooks/useDailyGoalPlan";
import { useDeliveries, useProfile } from "@/lib/data";
import { goalCompletionForecast } from "@/lib/metrics";
import { goalDailyStreak } from "@/lib/goal-streak";

/** Data (dd/MM) formatada para a projeção de conclusão da meta. */
const shortDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

/**
 * Mini-progresso da meta diária exibido na tela de Entregas, onde o
 * entregador passa a maior parte do tempo. Só aparece quando existe uma
 * meta configurada (mensal ou manual diária). Celebrações em 75%/100%
 * são disparadas uma única vez por dia via useGoalCelebrations.
 */
export function DailyGoalProgress() {
  const { now, plan, todayRevenue } = useDailyGoalPlan();
  const deliveries = useDeliveries();
  const profile = useProfile();

  /** Sequência de dias seguidos batendo a meta diária (client-only, v1). */
  const streak = useMemo(
    () =>
      goalDailyStreak({
        deliveries: deliveries.data ?? [],
        dailyTarget: plan.target,
        now,
        restDays: profile.data?.rest_days?.length ? new Set(profile.data.rest_days) : undefined,
      }),
    [deliveries.data, plan.target, now, profile.data?.rest_days],
  );

  /** Projeção de data para concluir a meta mensal pela média dos dias ativos. */
  const forecast = useMemo(
    () =>
      goalCompletionForecast({
        deliveries: deliveries.data ?? [],
        monthTarget: plan.monthTarget,
        date: now,
      }),
    [deliveries.data, plan.monthTarget, now],
  );

  const hasGoal = plan.target > 0;
  const percent = hasGoal ? Math.min(100, (todayRevenue / plan.target) * 100) : 0;
  const remaining = Math.max(0, plan.target - todayRevenue);
  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  useGoalCelebrations(
    useMemo(
      () =>
        hasGoal
          ? [
              {
                id: `entregas-diaria-${dayKey}`,
                label: "meta diária",
                value: todayRevenue,
                target: plan.target,
              },
            ]
          : [],
      [hasGoal, dayKey, todayRevenue, plan.target],
    ),
  );

  if (!hasGoal) return null;

  const reached = todayRevenue >= plan.target;

  return (
    <div className="surface-card mb-5 p-4" role="status" aria-label="Progresso da meta diária">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {reached ? (
            <Trophy className="size-4 shrink-0 text-emerald-500" />
          ) : (
            <Target className="size-4 shrink-0 text-primary" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight">
              {reached ? "Meta diária batida!" : `Meta de hoje: ${brl(plan.target)}`}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {reached
                ? `${brl(todayRevenue)} conquistados — mantenha o ritmo.`
                : `${brl(todayRevenue)} feitos · faltam ${brl(remaining)}`}
            </p>
          </div>
        </div>
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {Math.floor(percent)}%
        </span>
      </div>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            reached ? "bg-emerald-500" : "bg-primary"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      {(streak.current >= 2 || forecast) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {streak.current >= 2 && (
            <span className="flex items-center gap-1 font-medium text-orange-500">
              <Flame className="size-3.5" />
              {streak.current} {streak.current === 1 ? "dia" : "dias"} seguidos batendo a meta
            </span>
          )}
          {forecast && (
            <span>
              Meta mensal no ritmo atual:{" "}
              <span className="font-semibold text-foreground">
                {shortDate.format(forecast.date)}
              </span>{" "}
              ({brl(forecast.remainingRevenue)} restantes ÷ {brl(forecast.averageDailyRevenue)}/dia)
            </span>
          )}
        </div>
      )}
    </div>
  );
}

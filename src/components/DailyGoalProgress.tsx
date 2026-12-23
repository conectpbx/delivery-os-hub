import { useMemo } from "react";
import { Target, Trophy } from "lucide-react";
import { brl } from "@/lib/format";
import { useGoalCelebrations } from "@/lib/celebrate";
import { useDailyGoalPlan } from "@/hooks/useDailyGoalPlan";

/**
 * Mini-progresso da meta diária exibido na tela de Entregas, onde o
 * entregador passa a maior parte do tempo. Só aparece quando existe uma
 * meta configurada (mensal ou manual diária). Celebrações em 75%/100%
 * são disparadas uma única vez por dia via useGoalCelebrations.
 */
export function DailyGoalProgress() {
  const { now, plan, todayRevenue } = useDailyGoalPlan();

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
    </div>
  );
}

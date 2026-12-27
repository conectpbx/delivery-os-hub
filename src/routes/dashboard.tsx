import { deliveryLearningPeriod } from "@/lib/delivery-scope";
import { BonusIncome } from "@/components/BonusIncome";
import { bonusTotal, addBonusIncome } from "@/lib/app-challenges";
import { useAppChallenges } from "@/lib/data";
import { BrandSpinner } from "@/components/BrandLoader";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useMemo, useState } from "react";

const RevenueAreaChart = lazy(() => import("@/components/charts/RevenueAreaChart"));
import { Banknote, RefreshCw, Gauge, Timer, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OperationTimeStats } from "@/components/OperationTimeStats";
import { useOperationTime } from "@/lib/use-operation-time";
import { EmptyState, SectionCard, StatCard } from "@/components/ui-kit";
import { AppPerformance } from "@/components/AppPerformance";
const AppComparison = lazy(() =>
  import("@/components/AppComparison").then((m) => ({ default: m.AppComparison })),
);
import { SmartAlerts } from "@/components/SmartAlerts";
import { Button } from "@/components/ui/button";
import {
  useDeliveries,
  useExpenses,
  useFuelings,
  useGoals,
  useMaintenances,
  useProfile,
} from "@/lib/data";
import { brl, dateLabel, dateTimeLabel, minutesLabel, num, paymentMethodLabel } from "@/lib/format";
import { useGoalCelebrations } from "@/lib/celebrate";
import { useSmartAlerts } from "@/lib/alerts";
import {
  adaptiveDailyRevenueGoal,
  costPerKm,
  endOfDay,
  heatmap,
  inRange,
  monthRange,
  maintenanceReservePerKm,
  PERIODS,
  type Period,
  periodRange,
  startOfDay,
  summarize,
  summarizeOperational,
  summarizeRecordedCosts,
} from "@/lib/metrics";
import { useChainedDistance } from "@/lib/chained-distance";
import { useCalendarNow } from "@/hooks/useCalendarNow";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard do entregador — Delivery OS" },
      {
        name: "description",
        content:
          "Receita diária, lucro real, custos, quilometragem, tempo parado, ranking de aplicativos e mapa de calor de entregas.",
      },
      { property: "og:title", content: "Dashboard do entregador — Delivery OS" },
      {
        property: "og:description",
        content: "Acompanhe lucro real, custos e desempenho das suas entregas em tempo real.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Presets de período exibidos no dashboard (subconjunto de PERIODS, sem duplicar definição). */
const RANGES: readonly Period[] = PERIODS.filter((p) =>
  ["1", "7", "month", "prev-month"].includes(p.key),
);
const DEFAULT_RANGE: Period = RANGES[0] ?? PERIODS[0];

function Dashboard() {
  const now = useCalendarNow();
  // Padrão do painel: últimos 7 dias (RANGES[1]); fallback seguro para o primeiro preset.
  const [range, setRange] = useState<Period>(RANGES[1] ?? DEFAULT_RANGE);
  const challenges = useAppChallenges();
  const { from, to } = useMemo(() => periodRange(range ?? DEFAULT_RANGE, now), [now, range]);
  const deliveryWindow = useMemo(() => {
    const learning = deliveryLearningPeriod(now);
    return {
      from: new Date(Math.min(from.getTime(), learning.from!.getTime())),
      to: new Date(Math.max(to.getTime(), learning.to!.getTime())),
      overlap: true,
    };
  }, [from, to, now]);
  const deliveries = useDeliveries(deliveryWindow);
  const fuelings = useFuelings();
  const expenses = useExpenses();
  const maintenances = useMaintenances();
  const liveCosts = to.getTime() >= Date.now();
  const costFuelings = useFuelings({ from, to }, liveCosts);
  const costExpenses = useExpenses({ from, to }, liveCosts);
  const costMaintenances = useMaintenances({ from, to }, liveCosts);
  const profile = useProfile();
  const goals = useGoals();

  const deliveriesData = useMemo(() => deliveries.data ?? [], [deliveries.data]);
  const expensesData = useMemo(() => expenses.data ?? [], [expenses.data]);
  const fuelingsData = useMemo(() => fuelings.data ?? [], [fuelings.data]);
  const maintenancesData = useMemo(() => maintenances.data ?? [], [maintenances.data]);

  const cpk = useMemo(() => costPerKm(fuelingsData, profile.data), [fuelingsData, profile.data]);
  const maintenanceReserve = useMemo(
    () => maintenanceReservePerKm(maintenancesData),
    [maintenancesData],
  );
  const time = useOperationTime(from, to);
  const todayTime = useOperationTime(startOfDay(now), endOfDay(now));

  const periodDeliveries = useMemo(
    () => deliveriesData.filter((d) => inRange(d.occurred_at, from, to)),
    [deliveriesData, from, to],
  );
  const periodExpenses = useMemo(
    () => (costExpenses.data ?? []).filter((e) => inRange(e.occurred_at, from, to)),
    [costExpenses.data, from, to],
  );
  const periodMaint = useMemo(
    () => (costMaintenances.data ?? []).filter((m) => inRange(m.performed_at, from, to)),
    [costMaintenances.data, from, to],
  );
  const periodFuelings = useMemo(
    () => (costFuelings.data ?? []).filter((f) => inRange(f.occurred_at, from, to)),
    [costFuelings.data, from, to],
  );
  const cashBase = useMemo(
    () => summarizeRecordedCosts(periodDeliveries, periodExpenses, periodMaint, periodFuelings),
    [periodDeliveries, periodExpenses, periodFuelings, periodMaint],
  );
  const summaryBase = useMemo(
    () =>
      summarizeOperational(periodDeliveries, expensesData, cpk, maintenanceReserve.costPerKm, {
        from,
        to,
        maintenanceCostPerDay: maintenanceReserve.costPerDay,
        maintenanceItems: maintenanceReserve.items,
      }),
    [periodDeliveries, expensesData, cpk, maintenanceReserve, from, to],
  );
  const bonusIncome = bonusTotal(challenges.data ?? [], from, to);
  const cash = addBonusIncome(cashBase, bonusIncome);
  const s = addBonusIncome(summaryBase, bonusIncome);
  const operationalCpk = cpk + maintenanceReserve.costPerKm;
  const {
    chainKm,
    approximate: chainApproximate,
    partial: chainPartial,
  } = useChainedDistance(periodDeliveries);
  const { grid, max } = useMemo(() => heatmap(periodDeliveries), [periodDeliveries]);

  const series = useMemo(() => {
    const deliveriesByDay = new Map<string, typeof deliveriesData>();
    for (const delivery of deliveriesData) {
      const occurred = new Date(delivery.occurred_at);
      const key = `${occurred.getFullYear()}-${occurred.getMonth()}-${occurred.getDate()}`;
      const bucket = deliveriesByDay.get(key) ?? [];
      bucket.push(delivery);
      deliveriesByDay.set(key, bucket);
    }
    const days: { day: string; receita: number; lucro: number }[] = [];
    const cursor = startOfDay(from);
    const last = startOfDay(to);
    while (cursor.getTime() <= last.getTime()) {
      const dayFrom = startOfDay(cursor);
      const dayTo = endOfDay(cursor);
      const dayKey = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
      const dd = deliveriesByDay.get(dayKey) ?? [];
      const sum = summarizeOperational(dd, expensesData, cpk, maintenanceReserve.costPerKm, {
        from: dayFrom,
        to: dayTo,
        maintenanceCostPerDay: maintenanceReserve.costPerDay,
        maintenanceItems: maintenanceReserve.items,
      });
      days.push({
        day: dateLabel(dayFrom.toISOString()),
        receita: sum.revenue,
        lucro: sum.profit,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }, [deliveriesData, expensesData, cpk, maintenanceReserve, from, to]);

  const dailyGoalPlan = useMemo(
    () =>
      adaptiveDailyRevenueGoal({
        deliveries: deliveriesData,
        goals: goals.data ?? [],
        profile: profile.data,
        date: now,
      }),
    [deliveriesData, goals.data, profile.data, now],
  );
  const dailyGoal = dailyGoalPlan.target || Number(profile.data?.daily_goal ?? 200);
  const todayRevenue = useMemo(
    () =>
      summarize(
        deliveriesData.filter((d) => inRange(d.occurred_at, startOfDay(now), endOfDay(now))),
        [],
        [],
        cpk,
      ).revenue,
    [deliveriesData, now, cpk],
  );

  useGoalCelebrations([
    {
      id: `diaria-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-receita`,
      label: "Meta diária de receita",
      value: todayRevenue,
      target: dailyGoal,
    },
  ]);

  const smartAlerts = useSmartAlerts({
    deliveries: deliveriesData,
    fuelings: fuelingsData,
    maintenances: maintenancesData,
    expenses: expensesData,
    goals: goals.data ?? [],
    profile: profile.data,
    date: now,
    operationTime: todayTime,
  });

  const costsLoading =
    costFuelings.isPending || costExpenses.isPending || costMaintenances.isPending;
  const costsUnavailable = costFuelings.isError || costExpenses.isError || costMaintenances.isError;
  const refreshingCosts =
    costFuelings.isFetching || costExpenses.isFetching || costMaintenances.isFetching;
  const refreshCosts = () => {
    void costFuelings.refetch();
    void costExpenses.refetch();
    void costMaintenances.refetch();
  };
  return (
    <AppShell
      title="Dashboard"
      subtitle="Seu desempenho no período selecionado"
      actions={
        <div className="flex w-full min-w-0 gap-1 overflow-x-auto rounded-lg bg-muted p-1">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              size="sm"
              aria-pressed={range.key === r.key}
              variant={range.key === r.key ? "default" : "ghost"}
              className="min-h-11 shrink-0 px-3 text-xs"
              onClick={() => setRange(r)}
            >
              {r.label}
            </Button>
          ))}
        </div>
      }
    >
      {(costsUnavailable || time.isError) && (
        <div role="alert" className="mb-4 rounded-lg border border-destructive/30 p-3 text-sm">
          Alguns dados de custos ou jornada não puderam ser carregados.{" "}
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => {
              refreshCosts();
              time.retry();
            }}
          >
            Atualizar dados
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Receita do período"
          value={brl(s.revenue)}
          hint={`${s.count} entregas · ${brl(time.totalMin > 0 ? s.revenue / (time.totalMin / 60) : 0)}/hora`}
          tone="primary"
          icon={<Banknote className="size-4" />}
        />
        <StatCard
          label="Lucro operacional estimado"
          value={brl(s.profit)}
          hint={`Estimativa por km · margem ${num(s.revenue ? (s.profit / s.revenue) * 100 : 0)}%`}
          tone={s.profit >= 0 ? "success" : "destructive"}
          icon={<TrendingUp className="size-4" />}
        />
        <StatCard
          label="Custos registrados"
          value={
            costsLoading
              ? "Carregando…"
              : costsUnavailable
                ? "Indisponível"
                : brl(cash.fuelCost + cash.otherCost + cash.maintenanceCost)
          }
          hint={
            costsLoading
              ? "Buscando abastecimentos, despesas e manutenções…"
              : costsUnavailable
                ? "Total indisponível. Use Atualizar dados para tentar novamente."
                : `${range.label}: abastecimentos ${brl(cash.fuelCost)} · despesas ${brl(cash.otherCost)} · manutenção ${brl(cash.maintenanceCost)}`
          }
          tone="destructive"
          icon={
            <Button
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label="Atualizar custos registrados"
              title="Atualizar custos registrados"
              disabled={refreshingCosts}
              onClick={refreshCosts}
            >
              <RefreshCw className={refreshingCosts ? "size-4 animate-spin" : "size-4"} />
            </Button>
          }
        />
        <StatCard
          label="Quilometragem"
          value={`${num(s.distance)} km`}
          hint={
            `${brl(s.perKm)} por km registrado` +
            (chainKm != null
              ? ` · Pontos encadeados: ${num(chainKm)} km (${chainApproximate ? "aproximação" : "rota estimada"}${chainPartial ? ", parcial" : ""})`
              : " · Encadeamento sem pontos suficientes")
          }
          tone="primary"
          icon={<Gauge className="size-4" />}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Tempo fora das entregas"
          value={
            time.isPending
              ? "Carregando…"
              : time.isError
                ? "Indisponível"
                : minutesLabel(time.unassignedMin)
          }
          hint={
            time.isPending
              ? "Buscando entregas e jornadas…"
              : time.isError
                ? "Não foi possível consultar a jornada."
                : time.hasJourney
                  ? `Entregas/rotas ${minutesLabel(time.deliveryMin)} · Pausas ${minutesLabel(time.pauseMin)}${time.openDeliveryCount ? ` · ${time.openDeliveryCount} entrega(s) ainda em rota` : ""}`
                  : "Sem jornada registrada no período; considera somente esperas informadas."
          }
          tone="warning"
          icon={<Timer className="size-4" />}
        />
        <StatCard
          label="Lucro por caixa"
          value={
            costsLoading ? "Carregando…" : costsUnavailable ? "Indisponível" : brl(cash.profit)
          }
          hint={`Pagamentos no período: ${brl(cash.fuelCost + cash.otherCost + cash.maintenanceCost)}`}
          tone={cash.profit >= 0 ? "success" : "destructive"}
        />
        <StatCard
          label="Meta de hoje"
          value={`${num((todayRevenue / dailyGoal) * 100, 0)}%`}
          hint={`${brl(todayRevenue)} hoje${dailyGoalPlan.monthTarget > 0 ? ` · ${dailyGoalPlan.remainingDaysIncludingToday} ${dailyGoalPlan.usesWorkPattern ? "dias de trabalho" : "dias"} para ${brl(dailyGoalPlan.monthTarget)}` : ""}`}
        />
        <StatCard
          label="Reserva de manutenção"
          value={brl(s.maintenanceCost)}
          hint={`${brl(maintenanceReserve.costPerKm)}/km`}
        />
      </div>

      <details className="surface-card mt-4 min-w-0 p-4">
        <summary className="min-h-11 cursor-pointer text-sm font-medium">
          Detalhar receita e bonificações
        </summary>
        <BonusIncome query={challenges} from={from} to={to} deliveryRevenue={summaryBase.revenue} />
      </details>
      <AppPerformance
        bonuses={challenges.data ?? []}
        deliveries={periodDeliveries}
        costPerKm={operationalCpk}
        periodLabel={range.label}
        time={{ from: from, to, journeys: time.records, now: time.now }}
      />

      <SectionCard
        className="mt-4"
        title="Tempo de operação"
        description="Jornada, entregas e pausas no período selecionado"
      >
        <OperationTimeStats from={from} to={to} time={time} hideUnassigned />
      </SectionCard>
      <div className="mt-4">
        <SmartAlerts alerts={smartAlerts} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <SectionCard
          title="Receita x lucro operacional"
          description="Evolução diária das entregas, sem bonificações"
          className="lg:col-span-2"
        >
          {series.some((d) => d.receita > 0) ? (
            <div className="h-72 sm:h-80 lg:h-72">
              <Suspense
                fallback={
                  <div className="flex size-full flex-col items-center justify-center gap-3">
                    <BrandSpinner vehicle={profile.data?.vehicle} />
                    <p className="text-sm text-muted-foreground">Carregando gráfico…</p>
                  </div>
                }
              >
                <RevenueAreaChart data={series} />
              </Suspense>
            </div>
          ) : (
            <EmptyState>Registre entregas para ver a evolução.</EmptyState>
          )}
        </SectionCard>

        <Suspense fallback={null}>
          <AppComparison
            deliveries={periodDeliveries}
            costPerKm={operationalCpk}
            periodLabel={range.label}
            time={{ from, to, journeys: time.records, now: time.now }}
          />
        </Suspense>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Mapa de calor de entregas"
          description="Ganhos por dia da semana e hora no período selecionado"
        >
          <div className="overflow-x-auto">
            <div className="min-w-[520px] space-y-1">
              {grid.map((row, day) => (
                <div key={day} className="flex items-center gap-1">
                  <span className="w-8 text-[10px] text-muted-foreground">{WEEKDAYS[day]}</span>
                  {row.map((v, hour) => (
                    <span
                      key={hour}
                      title={`${WEEKDAYS[day]} ${hour}h · ${brl(v)}`}
                      className="h-4 flex-1 rounded-[3px] bg-primary"
                      style={{ opacity: v ? 0.15 + (v / max) * 0.85 : 0.06 }}
                    />
                  ))}
                </div>
              ))}
              <div className="flex gap-1 pl-9 pt-1 text-[9px] text-muted-foreground">
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="flex-1 text-center">
                    {h % 3 === 0 ? h : ""}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Histórico recente"
          description="Últimas entregas do período selecionado"
        >
          {periodDeliveries.length ? (
            <ul className="divide-y divide-border">
              {periodDeliveries.slice(0, 8).map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{d.app_name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {dateTimeLabel(d.occurred_at)} · {paymentMethodLabel(d.payment_method)} ·{" "}
                      {num(Number(d.distance_km))} km · {d.dropoff_address ?? "sem endereço"}
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-success">
                    {brl(Number(d.earnings) + Number(d.tip))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>Nenhuma entrega registrada ainda.</EmptyState>
          )}
        </SectionCard>
      </div>
    </AppShell>
  );
}

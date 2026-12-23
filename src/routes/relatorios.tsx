import { BonusIncome } from "@/components/BonusIncome";
import { bonusTotal, addBonusIncome } from "@/lib/app-challenges";
import { useAppChallenges } from "@/lib/data";
import { BrandSpinner } from "@/components/BrandLoader";
import { AppPerformance } from "@/components/AppPerformance";
import { AppComparison } from "@/components/AppComparison";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";

const MonthsBarChart = lazy(() => import("@/components/charts/MonthsBarChart"));
import { FileDown, Gauge, PackageCheck, Printer, Route as RouteIcon } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OperationTimeStats } from "@/components/OperationTimeStats";
import { JourneyPauseReport } from "@/components/JourneyPauseReport";
import { useOperationTime } from "@/lib/use-operation-time";
import { deliveryMinutes } from "@/lib/operation-time";
import { EmptyState, SectionCard, StatCard } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDeliveries, useExpenses, useFuelings, useMaintenances, useProfile } from "@/lib/data";
import {
  brl,
  dateTimeLabel,
  downloadCsv,
  minutesLabel,
  monthLabel,
  num,
  paymentMethodLabel,
  localDateValue,
} from "@/lib/format";
import {
  byMonth,
  byMonthRecordedCosts,
  costPerKm,
  costsByCategory,
  filterByRange,
  maintenanceReservePerKm,
  reportBreakdown,
  summarizeOperational,
  summarizeRecordedCosts,
  type ReportGranularity,
} from "@/lib/metrics";
import { PeriodFilter, PeriodSummary, usePeriodSelection } from "@/components/PeriodFilter";

export const Route = createFileRoute("/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios em PDF e Excel — Delivery OS" },
      {
        name: "description",
        content:
          "Compare meses, exporte planilhas em Excel e gere relatórios em PDF do seu desempenho como entregador.",
      },
      { property: "og:title", content: "Relatórios e exportações — Delivery OS" },
      {
        property: "og:description",
        content: "Comparação entre meses, exportação para Excel e relatório em PDF.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Relatorios,
});

function Relatorios() {
  const challenges = useAppChallenges();
  const deliveries = useDeliveries();
  const expenses = useExpenses();
  const fuelings = useFuelings();
  const maintenances = useMaintenances();
  const profile = useProfile();
  const period = usePeriodSelection(0);
  const time = useOperationTime(period.fromDate, period.toDate);
  const [granularity, setGranularity] = useState<ReportGranularity>("day");
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const beforePrint = () => flushSync(() => setPrinting(true));
    const afterPrint = () => setPrinting(false);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);
  const printPanelProps = printing ? { forceMount: true as const } : {};

  const deliveriesData = useMemo(() => deliveries.data ?? [], [deliveries.data]);
  const expensesData = useMemo(() => expenses.data ?? [], [expenses.data]);
  const fuelingsData = useMemo(() => fuelings.data ?? [], [fuelings.data]);
  const maintenancesData = useMemo(() => maintenances.data ?? [], [maintenances.data]);

  const cpk = useMemo(() => costPerKm(fuelingsData, profile.data), [fuelingsData, profile.data]);
  const maintenanceReserve = useMemo(
    () => maintenanceReservePerKm(maintenancesData),
    [maintenancesData],
  );
  const perDeliveries = useMemo(
    () => filterByRange(deliveriesData, (d) => d.occurred_at, period.fromDate, period.toDate),
    [deliveriesData, period.fromDate, period.toDate],
  );
  const perExpenses = useMemo(
    () => filterByRange(expensesData, (e) => e.occurred_at, period.fromDate, period.toDate),
    [expensesData, period.fromDate, period.toDate],
  );
  const perMaint = useMemo(
    () => filterByRange(maintenancesData, (m) => m.performed_at, period.fromDate, period.toDate),
    [maintenancesData, period.fromDate, period.toDate],
  );
  const perFuelings = useMemo(
    () => filterByRange(fuelingsData, (f) => f.occurred_at, period.fromDate, period.toDate),
    [fuelingsData, period.fromDate, period.toDate],
  );

  const months = useMemo(
    () =>
      byMonthRecordedCosts(deliveriesData, expensesData, fuelingsData, maintenancesData).slice(-12),
    [deliveriesData, expensesData, fuelingsData, maintenancesData],
  );
  const totalBase = useMemo(
    () => summarizeRecordedCosts(perDeliveries, perExpenses, perMaint, perFuelings),
    [perDeliveries, perExpenses, perFuelings, perMaint],
  );
  const operationalBase = useMemo(
    () =>
      summarizeOperational(perDeliveries, expensesData, cpk, maintenanceReserve.costPerKm, {
        from: period.fromDate,
        to: period.toDate,
        maintenanceCostPerDay: maintenanceReserve.costPerDay,
        maintenanceItems: maintenanceReserve.items,
      }),
    [perDeliveries, expensesData, cpk, maintenanceReserve, period.fromDate, period.toDate],
  );
  const bonusIncome = bonusTotal(challenges.data ?? [], period.fromDate, period.toDate);
  const total = addBonusIncome(totalBase, bonusIncome);
  const operational = addBonusIncome(operationalBase, bonusIncome);
  const operationalMonths = useMemo(
    () => byMonth(deliveriesData, expensesData, cpk + maintenanceReserve.costPerKm).slice(-12),
    [deliveriesData, expensesData, cpk, maintenanceReserve.costPerKm],
  );
  const categories = useMemo(() => costsByCategory(perExpenses), [perExpenses]);
  const totalCost = total.fuelCost + total.otherCost + total.maintenanceCost;
  const totalMinutes = time.totalMin;
  const activeDays = useMemo(
    () =>
      new Set(perDeliveries.map((delivery) => localDateValue(new Date(delivery.occurred_at)))).size,
    [perDeliveries],
  );
  const breakdown = useMemo(
    () =>
      reportBreakdown(
        deliveriesData,
        perExpenses,
        perFuelings,
        perMaint,
        granularity,
        time.records,
        time.now,
        { from: period.fromDate, to: period.toDate },
      ).filter((row) => row.from <= period.toDate && row.to >= period.fromDate),
    [
      granularity,
      deliveriesData,
      perExpenses,
      perFuelings,
      perMaint,
      time.records,
      time.now,
      period.fromDate,
      period.toDate,
    ],
  );
  const chart = useMemo(
    () =>
      operationalMonths.map((m) => ({
        mes: monthLabel(m.month),
        receita: m.revenue,
        lucro: m.profit,
      })),
    [operationalMonths],
  );

  const costRows: { label: string; value: number; hint?: string }[] = useMemo(
    () => [
      {
        label: "Combustível abastecido",
        value: total.fuelCost,
        hint: `${perFuelings.length} abastecimento(s)`,
      },
      { label: "Manutenção", value: total.maintenanceCost, hint: `${perMaint.length} serviço(s)` },
      ...categories.map((c) => ({ label: `Despesa · ${c.category}`, value: c.amount })),
    ],
    [categories, perFuelings.length, perMaint.length, total.fuelCost, total.maintenanceCost],
  );

  function exportDeliveries() {
    downloadCsv("entregas-delivery-os.csv", [
      [
        "Data",
        "Aplicativo",
        "Forma de recebimento",
        "Ganho",
        "Gratificação do cliente",
        "KM",
        "Duração (min)",
        "Parado (min)",
        "Destino",
        "Início da entrega",
        "Término da entrega",
        "Estimativa da rota (min)",
      ],
      ...perDeliveries.map((d) => [
        dateTimeLabel(d.occurred_at),
        d.app_name,
        paymentMethodLabel(d.payment_method),
        Number(d.earnings),
        Number(d.tip),
        Number(d.distance_km),
        deliveryMinutes(d, time.now),
        Number(d.idle_min),
        d.dropoff_address ?? "",
        d.started_at || d.ended_at || d.status === "em_rota" || d.status === "cancelada"
          ? dateTimeLabel(d.started_at ?? d.occurred_at)
          : "",
        d.ended_at ? dateTimeLabel(d.ended_at) : "",
        d.estimated_duration_min ?? "",
      ]),
    ]);
  }

  function exportMonths() {
    downloadCsv("resumo-mensal-delivery-os.csv", [
      [
        "Mês",
        "Receita de entregas (sem bonificações)",
        "KM",
        "Custos",
        "Lucro (sem bonificações)",
        "Entregas",
      ],
      ...months.map((m) => [monthLabel(m.month), m.revenue, m.km, m.cost, m.profit, m.count]),
    ]);
  }

  function exportCosts() {
    downloadCsv("custos-delivery-os.csv", [
      ["Item", "Valor", "Tipo"],
      ...costRows.map((r) => [r.label, r.value, "Pago"]),
      ["Reserva de manutenção", operational.maintenanceCost, "Operacional (não somar ao pago)"],
    ]);
  }

  function exportBreakdown() {
    downloadCsv(`detalhamento-${granularity}-delivery-os.csv`, [
      [
        "Período",
        "Entregas",
        "KM",
        "Horas em entrega",
        "Horas paradas",
        "Horas de jornada registrada",
        "Horas totais consideradas",
        "Horas fora das entregas",
        "Horas em pausas",
        "Receita de entregas (sem bonificações)",
        "Combustível",
        "Outros gastos",
        "Manutenção",
        "Custos totais",
        "Lucro (sem bonificações)",
        "Receita/KM",
        "Custo/KM",
        "Lucro/Hora",
      ],
      ...breakdown.map((row) => [
        breakdownLabel(row.from, row.to, granularity),
        row.count,
        row.distance,
        row.workedMin / 60,
        row.idleMin / 60,
        row.journeyMin / 60,
        row.totalMin / 60,
        row.unassignedMin / 60,
        row.pauseMin / 60,
        row.revenue,
        row.fuelCost,
        row.otherCost,
        row.maintenanceCost,
        row.totalCost,
        row.profit,
        row.revenuePerKm,
        row.costPerKm,
        row.profitPerHour,
      ]),
    ]);
  }

  function exportJourneys() {
    downloadCsv("jornadas-delivery-os.csv", [
      ["Início", "Término", "Duração (min)", "KM", "Fonte"],
      ...time.records
        .filter(
          (j) =>
            Date.parse(j.started_at) <= period.toDate.getTime() &&
            Date.parse(j.ended_at ?? time.now.toISOString()) >= period.fromDate.getTime(),
        )
        .map((j) => [
          dateTimeLabel(j.started_at),
          j.ended_at ? dateTimeLabel(j.ended_at) : "Em andamento",
          ((j.ended_at ? Date.parse(j.ended_at) : time.now.getTime()) - Date.parse(j.started_at)) /
            60000,
          j.distance_km,
          j.source,
        ]),
    ]);
  }

  return (
    <AppShell
      title="Relatórios"
      subtitle={`Período: ${period.label}`}
      actions={
        <div className="flex flex-wrap gap-2">
          <PeriodFilter selection={period} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="min-h-11 gap-2">
                <FileDown className="size-4" /> Exportar Excel
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={exportDeliveries}>Entregas do período</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportMonths}>Resumo mensal</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportCosts}>Custos do período</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportJourneys}>Jornadas do período</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportBreakdown}>
                Detalhamento da operação
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button size="sm" className="min-h-11 gap-2" onClick={() => window.print()}>
            <Printer className="size-4" /> Gerar PDF
          </Button>
        </div>
      }
    >
      <PeriodSummary selection={period} />
      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Receita acumulada"
          value={brl(total.revenue)}
          hint={`${total.count} entregas · ${period.label.toLowerCase()}`}
          tone="primary"
        />
        <StatCard
          label="Lucro por caixa"
          value={brl(total.profit)}
          hint={`Margem ${num(total.revenue ? (total.profit / total.revenue) * 100 : 0)}%`}
          tone={total.profit >= 0 ? "success" : "destructive"}
        />
        <StatCard
          label="Lucro operacional estimado"
          value={brl(operational.profit)}
          hint={`Estimativa por km · reserva ${brl(operational.maintenanceCost)}`}
          tone={operational.profit >= 0 ? "success" : "destructive"}
        />
        <StatCard
          label="Custos no período"
          value={brl(totalCost)}
          tone="destructive"
          hint={`${brl(total.fuelCost)} combustível`}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Quilômetros rodados"
          value={`${num(total.distance)} km`}
          hint={`${activeDays} dia(s) com atividade`}
          icon={<RouteIcon className="size-4" />}
        />
        <StatCard
          label="Valor médio por entrega"
          value={brl(total.count ? totalBase.revenue / total.count : 0)}
          hint="Entregas e gratificações, sem bonificações"
        />
        <StatCard
          label="Custo por km"
          value={brl(total.distance ? totalCost / total.distance : 0)}
          hint={`Receita ${brl(total.perKm)}/km`}
          icon={<Gauge className="size-4" />}
        />
        <StatCard
          label="Lucro por hora"
          value={brl(totalMinutes ? total.profit / (totalMinutes / 60) : 0)}
          hint={`${total.count} entregas · ${activeDays ? num(total.count / activeDays) : "0,0"}/dia`}
          tone={total.profit >= 0 ? "success" : "destructive"}
          icon={<PackageCheck className="size-4" />}
        />
      </div>

      <Tabs defaultValue="operation" className="mt-6 min-w-0">
        <TabsList
          aria-label="Detalhes dos relatórios"
          className="no-print grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4"
        >
          <TabsTrigger value="operation" className="min-h-11">
            Operação
          </TabsTrigger>
          <TabsTrigger value="apps" className="min-h-11">
            Aplicativos
          </TabsTrigger>
          <TabsTrigger value="costs" className="min-h-11">
            Custos e receita
          </TabsTrigger>
          <TabsTrigger value="months" className="min-h-11">
            Evolução mensal
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="operation"
          {...printPanelProps}
          className="report-details data-[state=inactive]:hidden print:block"
        >
          <OperationTimeStats time={time} from={period.fromDate} to={period.toDate} />
          <SectionCard
            className="report-section mt-4"
            title="Detalhamento da operação"
            description="Entregas, gastos e rentabilidade por período, sem bonificações; os recebimentos estão na composição da receita"
            actions={
              <div className="no-print flex flex-wrap items-center gap-2">
                <div className="flex rounded-lg bg-muted p-1">
                  {(
                    [
                      ["day", "Dia"],
                      ["week", "Semana"],
                      ["month", "Mês"],
                    ] as const
                  ).map(([value, label]) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={granularity === value ? "default" : "ghost"}
                      className="h-7 px-3 text-xs"
                      onClick={() => setGranularity(value)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                <Button variant="outline" size="sm" className="h-8 gap-2" onClick={exportBreakdown}>
                  <FileDown className="size-4" /> Exportar
                </Button>
              </div>
            }
          >
            {breakdown.length ? (
              <div>
                <div className="space-y-3 xl:hidden print:hidden">
                  {breakdown.map((row) => (
                    <article key={row.key} className="min-w-0 rounded-lg border border-border p-3">
                      <h3 className="break-words text-sm font-semibold">
                        {breakdownLabel(row.from, row.to, granularity)}
                      </h3>
                      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
                        {[
                          ["Entregas", String(row.count)],
                          ["Quilômetros", `${num(row.distance)} km`],
                          ["Jornada registrada", minutesLabel(row.journeyMin)],
                          ["Tempo total", minutesLabel(row.totalMin)],
                          ["Entregas/rotas", minutesLabel(row.workedMin)],
                          ["Fora das entregas", minutesLabel(row.unassignedMin)],
                          ["Pausas", minutesLabel(row.pauseMin)],
                          ["Receita", brl(row.revenue)],
                          ["Gastos", brl(row.totalCost)],
                          ["Combustível", brl(row.fuelCost)],
                          ["Outros gastos", brl(row.otherCost)],
                          ["Manutenção", brl(row.maintenanceCost)],
                          ["Lucro", brl(row.profit)],
                          ["Receita/km", brl(row.revenuePerKm)],
                          ["Lucro/h", brl(row.profitPerHour)],
                        ].map(([label, value]) => (
                          <div key={label} className="min-w-0">
                            <dt className="break-words text-xs text-muted-foreground">{label}</dt>
                            <dd className="mt-1 break-words font-medium tabular-nums">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  ))}
                </div>
                <div className="hidden overflow-x-auto xl:block print:block">
                  <table className="w-full min-w-[980px] text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="pb-2 pr-4 font-medium">Período</th>
                        <th className="px-2 pb-2 text-right font-medium">Entregas</th>
                        <th className="px-2 pb-2 text-right font-medium">KM</th>
                        <th className="px-2 pb-2 text-right font-medium">Jornada</th>
                        <th className="px-2 pb-2 text-right font-medium">Entregas/rotas</th>
                        <th className="px-2 pb-2 text-right font-medium">Fora das entregas</th>
                        <th className="px-2 pb-2 text-right font-medium">Pausas</th>
                        <th className="px-2 pb-2 text-right font-medium">Tempo total</th>
                        <th className="px-2 pb-2 text-right font-medium">Receita</th>
                        <th className="px-2 pb-2 text-right font-medium">Gastos</th>
                        <th className="px-2 pb-2 text-right font-medium">Lucro</th>
                        <th className="px-2 pb-2 text-right font-medium">R$/km</th>
                        <th className="pl-2 pb-2 text-right font-medium">Lucro/h</th>
                      </tr>
                    </thead>
                    <tbody>
                      {breakdown.map((row) => (
                        <tr key={row.key} className="border-b border-border/60 last:border-0">
                          <td className="py-3 pr-4">
                            <p className="font-medium">
                              {breakdownLabel(row.from, row.to, granularity)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {brl(row.fuelCost)} combustível · {brl(row.otherCost)} outros
                            </p>
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">{row.count}</td>
                          <td className="px-2 py-3 text-right tabular-nums">{num(row.distance)}</td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {minutesLabel(row.journeyMin)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {minutesLabel(row.workedMin)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {minutesLabel(row.unassignedMin)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {minutesLabel(row.pauseMin)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            <span>{minutesLabel(row.totalMin)}</span>
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">{brl(row.revenue)}</td>
                          <td className="px-2 py-3 text-right tabular-nums text-destructive">
                            {brl(row.totalCost)}
                          </td>
                          <td
                            className={`px-2 py-3 text-right font-semibold tabular-nums ${row.profit >= 0 ? "text-success" : "text-destructive"}`}
                          >
                            {brl(row.profit)}
                          </td>
                          <td className="px-2 py-3 text-right tabular-nums">
                            {brl(row.revenuePerKm)}
                          </td>
                          <td className="pl-2 py-3 text-right tabular-nums">
                            {brl(row.profitPerHour)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <EmptyState>Nenhum lançamento encontrado neste período.</EmptyState>
            )}
          </SectionCard>

          <JourneyPauseReport
            journeys={time.records}
            from={period.fromDate}
            to={period.toDate}
            now={time.now}
          />
        </TabsContent>
        <TabsContent
          value="apps"
          {...printPanelProps}
          className="report-details data-[state=inactive]:hidden print:block"
        >
          <AppComparison
            detailed
            deliveries={perDeliveries}
            costPerKm={cpk + maintenanceReserve.costPerKm}
            periodLabel={period.label}
            time={{
              from: period.fromDate,
              to: period.toDate,
              journeys: time.records,
              now: time.now,
            }}
          />
          <AppPerformance
            detailed
            summaryOnlyForSelection
            bonuses={challenges.data ?? []}
            deliveries={perDeliveries}
            costPerKm={cpk + maintenanceReserve.costPerKm}
            periodLabel={period.label}
            time={{
              from: period.fromDate,
              to: period.toDate,
              journeys: time.records,
              now: time.now,
            }}
          />
        </TabsContent>
        <TabsContent
          value="costs"
          {...printPanelProps}
          className="report-details data-[state=inactive]:hidden print:block"
        >
          <BonusIncome
            query={challenges}
            from={period.fromDate}
            to={period.toDate}
            deliveryRevenue={totalBase.revenue}
          />
          <SectionCard
            className="report-section mt-4"
            title="Detalhamento dos custos"
            description={`Período: ${period.label}`}
          >
            {totalCost > 0 ? (
              <ul className="space-y-1">
                {costRows
                  .filter((r) => r.value > 0)
                  .map((r) => (
                    <li key={r.label} className="rounded-lg px-2 py-2.5 hover:bg-muted/50">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{r.label}</p>
                          {r.hint ? (
                            <p className="truncate text-xs text-muted-foreground">{r.hint}</p>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums">
                            {brl(r.value)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {num(totalCost ? (r.value / totalCost) * 100 : 0)}%
                          </span>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-destructive/70"
                          style={{
                            width: `${Math.min(100, totalCost ? (r.value / totalCost) * 100 : 0)}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                <li className="mt-2 flex items-center justify-between gap-3 border-t border-border px-2 pt-3">
                  <p className="text-sm font-semibold">Total considerado no lucro</p>
                  <span className="text-sm font-semibold tabular-nums text-destructive">
                    {brl(totalCost)}
                  </span>
                </li>
              </ul>
            ) : (
              <EmptyState>Nenhum custo registrado neste período.</EmptyState>
            )}
          </SectionCard>
        </TabsContent>
        <TabsContent
          value="months"
          {...printPanelProps}
          className="report-details data-[state=inactive]:hidden print:block"
        >
          <SectionCard
            className="report-section mt-4"
            title="Comparação entre meses"
            description="Receita x lucro operacional das entregas, sem bonificações"
          >
            {chart.length ? (
              <div className="h-80 sm:h-96">
                <Suspense
                  fallback={
                    <div className="flex size-full flex-col items-center justify-center gap-3">
                      <BrandSpinner vehicle={profile.data?.vehicle} />
                      <p className="text-sm text-muted-foreground">Carregando gráfico…</p>
                    </div>
                  }
                >
                  <MonthsBarChart data={chart} />
                </Suspense>
              </div>
            ) : (
              <EmptyState>Sem dados suficientes para comparar meses.</EmptyState>
            )}
            <h3 className="mb-3 mt-6 text-sm font-semibold">
              Resumo mensal de entregas (sem bonificações)
            </h3>
            {months.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2">Mês</th>
                      <th className="py-2 text-right">Entregas</th>
                      <th className="py-2 text-right">KM</th>
                      <th className="py-2 text-right">Receita</th>
                      <th className="py-2 text-right">Custos</th>
                      <th className="py-2 text-right">Lucro</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...months].reverse().map((m) => (
                      <tr key={m.month} className="border-b border-border/60">
                        <td className="py-2">{monthLabel(m.month)}</td>
                        <td className="py-2 text-right tabular-nums">{m.count}</td>
                        <td className="py-2 text-right tabular-nums">{num(m.km)}</td>
                        <td className="py-2 text-right tabular-nums">{brl(m.revenue)}</td>
                        <td className="py-2 text-right tabular-nums">{brl(m.cost)}</td>
                        <td className="py-2 text-right font-medium tabular-nums">
                          {brl(m.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState>Nenhum mês registrado.</EmptyState>
            )}
          </SectionCard>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

function breakdownLabel(from: Date, to: Date, granularity: ReportGranularity) {
  if (granularity === "month") {
    return from.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  }
  const short = (date: Date) =>
    date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  if (granularity === "week") return `${short(from)} — ${short(to)}`;
  return from.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
}

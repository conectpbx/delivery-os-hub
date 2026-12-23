import {
  dateTimeLabel,
  downloadCsv,
  monthLabel,
  paymentMethodLabel,
} from "./format";
import { deliveryMinutes, type WorkJourney } from "./operation-time";
import type { Delivery, Expense, Fueling, Maintenance } from "./data";
import type { ReportBreakdownRow, ReportGranularity, Summary } from "./metrics";

/** Cabeçalhos + linhas do CSV de entregas (usado na exportação e nos testes). */
export function deliveryRows(deliveries: Delivery[], now = new Date()): (string | number)[][] {
  return [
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
    ...deliveries.map((d) => [
      dateTimeLabel(d.occurred_at),
      d.app_name,
      paymentMethodLabel(d.payment_method),
      Number(d.earnings),
      Number(d.tip),
      Number(d.distance_km),
      deliveryMinutes(d, now),
      Number(d.idle_min),
      d.dropoff_address ?? "",
      // Entregas em andamento/canceladas não têm início registrado: usa a data do lançamento.
      d.started_at || d.ended_at || d.status === "em_rota" || d.status === "cancelada"
        ? dateTimeLabel(d.started_at ?? d.occurred_at)
        : "",
      d.ended_at ? dateTimeLabel(d.ended_at) : "",
      d.estimated_duration_min ?? "",
    ]),
  ];
}

export function exportDeliveriesCsv(deliveries: Delivery[], now = new Date()) {
  downloadCsv("entregas-delivery-os.csv", deliveryRows(deliveries, now));
}

export function monthlySummaryRows(
  months: { month: string; revenue: number; km: number; cost: number; profit: number; count: number }[],
): (string | number)[][] {
  return [
    [
      "Mês",
      "Receita de entregas (sem bonificações)",
      "KM",
      "Custos",
      "Lucro (sem bonificações)",
      "Entregas",
    ],
    ...months.map((m) => [monthLabel(m.month), m.revenue, m.km, m.cost, m.profit, m.count]),
  ];
}

export function exportMonthsCsv(
  months: { month: string; revenue: number; km: number; cost: number; profit: number; count: number }[],
) {
  downloadCsv("resumo-mensal-delivery-os.csv", monthlySummaryRows(months));
}

export function exportCostsCsv(costRows: { label: string; value: number }[], total: Summary) {
  downloadCsv("custos-delivery-os.csv", [
    ["Item", "Valor", "Tipo"],
    ...costRows.map((r) => [r.label, r.value, "Pago"]),
    ["Reserva de manutenção", total.maintenanceCost, "Operacional (não somar ao pago)"],
  ]);
}

export function breakdownRows(
  breakdown: ReportBreakdownRow[],
  label: (row: ReportBreakdownRow) => string,
): (string | number)[][] {
  return [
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
      label(row),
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
  ];
}

export function exportBreakdownCsv(
  breakdown: ReportBreakdownRow[],
  granularity: ReportGranularity,
  label: (row: ReportBreakdownRow) => string,
) {
  downloadCsv(`detalhamento-${granularity}-delivery-os.csv`, breakdownRows(breakdown, label));
}

export function journeyRows(
  journeys: WorkJourney[],
  from: Date,
  to: Date,
  now: Date,
): (string | number)[][] {
  return [
    ["Início", "Término", "Duração (min)", "KM", "Fonte"],
    ...journeys
      .filter(
        (j) =>
          Date.parse(j.started_at) <= to.getTime() &&
          Date.parse(j.ended_at ?? now.toISOString()) >= from.getTime(),
      )
      .map((j) => [
        dateTimeLabel(j.started_at),
        j.ended_at ? dateTimeLabel(j.ended_at) : "Em andamento",
        ((j.ended_at ? Date.parse(j.ended_at) : now.getTime()) - Date.parse(j.started_at)) / 60000,
        j.distance_km,
        j.source,
      ]),
  ];
}

export function exportJourneysCsv(journeys: WorkJourney[], from: Date, to: Date, now: Date) {
  downloadCsv("jornadas-delivery-os.csv", journeyRows(journeys, from, to, now));
}

export type { Delivery, Expense, Fueling, Maintenance };

import { recordedDistanceKm } from "./distance-values";
import { calendarWeekRange } from "./calendar-week";
import { isCountable } from "./countable";
import type { Delivery, Expense, Fueling, Goal, Maintenance, Profile } from "./data";
import { monthKey, parseDateValue } from "./format";
import {
  deliveryInterval,
  deliveryMinutes,
  operationTime,
  type WorkJourney,
} from "./operation-time";

const BUSINESS_TIME_ZONE = "America/Sao_Paulo";

/** Converte um instante para a data/hora civil usada pelo negócio. */
function operationalDate(value: string) {
  const instant = parseDateValue(value);
  if (!value.includes("T")) return instant;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value ?? 0);
  return new Date(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
}

export function avgFuelPrice(fuelings: Fueling[]) {
  let liters = 0,
    paid = 0;
  const legacyPrices: number[] = [];
  for (const fueling of fuelings) {
    const volume = Number(fueling.liters),
      price = Number(fueling.price_per_liter),
      total = Number(fueling.total);
    const validPrice = Number.isFinite(price) && price > 0;
    if (validPrice) legacyPrices.push(price);
    if (!Number.isFinite(volume) || volume <= 0) continue;
    const cost = Number.isFinite(total) && total > 0 ? total : validPrice ? volume * price : 0;
    if (!Number.isFinite(cost) || cost <= 0) continue;
    liters += volume;
    paid += cost;
  }
  if (liters > 0) return paid / liters;
  return legacyPrices.length
    ? legacyPrices.reduce((sum, price) => sum + price, 0) / legacyPrices.length
    : 6.1;
}

export function costPerKm(fuelings: Fueling[], profile: Profile | null | undefined) {
  const efficiency = Number(profile?.fuel_efficiency);
  const eff = Number.isFinite(efficiency) && efficiency > 0 ? efficiency : 12;
  return avgFuelPrice(fuelings) / eff;
}

export type MaintenanceReserveItem = {
  maintenance: Maintenance;
  intervalKm: number;
  costPerKm: number;
  intervalDays: number;
  costPerDay: number;
  basis: "km" | "day";
};

export type MaintenanceReserve = {
  costPerKm: number;
  costPerDay: number;
  items: MaintenanceReserveItem[];
  incomplete: Maintenance[];
};

/** Usa somente o ciclo mais recente de cada serviço para não somar ciclos já encerrados. */
export function maintenanceReservePerKm(maintenances: Maintenance[]): MaintenanceReserve {
  const latestByType = new Map<string, Maintenance>();
  const sorted = [...maintenances].sort(
    (a, b) => parseDateValue(b.performed_at).getTime() - parseDateValue(a.performed_at).getTime(),
  );

  for (const maintenance of sorted) {
    const key = maintenance.service_type.trim().toLocaleLowerCase("pt-BR");
    if (!latestByType.has(key)) latestByType.set(key, maintenance);
  }

  const items: MaintenanceReserveItem[] = [];
  const incomplete: Maintenance[] = [];
  for (const maintenance of latestByType.values()) {
    const currentKm = Number(maintenance.odometer);
    const nextKm = Number(maintenance.next_due_km);
    const cost = Number(maintenance.cost);
    const intervalKm = nextKm - currentKm;
    const performedAt = startOfDay(parseDateValue(maintenance.performed_at));
    const dueAt = maintenance.next_due_date
      ? startOfDay(parseDateValue(maintenance.next_due_date))
      : null;
    const intervalDays = dueAt
      ? Math.round((dueAt.getTime() - performedAt.getTime()) / 86400000)
      : 0;
    if (!Number.isFinite(cost) || cost < 0) {
      incomplete.push(maintenance);
      continue;
    }
    if (
      maintenance.odometer != null &&
      maintenance.next_due_km != null &&
      Number.isFinite(intervalKm) &&
      intervalKm > 0
    ) {
      items.push({
        maintenance,
        intervalKm,
        costPerKm: cost / intervalKm,
        intervalDays,
        costPerDay: 0,
        basis: "km",
      });
    } else if (intervalDays > 0) {
      items.push({
        maintenance,
        intervalKm: 0,
        costPerKm: 0,
        intervalDays,
        costPerDay: cost / intervalDays,
        basis: "day",
      });
    } else {
      incomplete.push(maintenance);
    }
  }

  return {
    costPerKm: items.reduce((sum, item) => sum + item.costPerKm, 0),
    costPerDay: items.reduce((sum, item) => sum + item.costPerDay, 0),
    items,
    incomplete,
  };
}

function calendarDays(from: Date, to: Date) {
  const first = startOfDay(from).getTime();
  const last = startOfDay(to).getTime();
  return Math.max(0, Math.round((last - first) / 86400000) + 1);
}

function maintenanceCostByDay(items: MaintenanceReserveItem[], from: Date, to: Date) {
  const rangeStart = startOfDay(from);
  const rangeEndExclusive = startOfDay(to);
  rangeEndExclusive.setDate(rangeEndExclusive.getDate() + 1);
  return items.reduce((total, item) => {
    if (item.basis !== "day" || !item.maintenance.next_due_date) return total;
    const cycleStart = startOfDay(parseDateValue(item.maintenance.performed_at));
    const cycleEnd = startOfDay(parseDateValue(item.maintenance.next_due_date));
    const overlapStart = Math.max(cycleStart.getTime(), rangeStart.getTime());
    const overlapEnd = Math.min(cycleEnd.getTime(), rangeEndExclusive.getTime());
    const days = Math.max(0, Math.round((overlapEnd - overlapStart) / 86400000));
    return total + days * item.costPerDay;
  }, 0);
}

/** Retorna o próximo vencimento mensal, preservando o dia ou usando o último dia do mês. */
export function nextMonthlyDueDate(value: string | Date) {
  const date = startOfDay(typeof value === "string" ? parseDateValue(value) : value);
  const targetMonth = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 2, 0).getDate();
  targetMonth.setDate(Math.min(date.getDate(), lastDay));
  return targetMonth;
}

function usesMonthlyAllocation(expense: Expense) {
  if (expense.allocation_method) return expense.allocation_method === "monthly";
  // Compatibilidade com registros de seguro salvos antes da coluna de rateio existir.
  return expense.category.trim().toLocaleLowerCase("pt-BR") === "seguro";
}

/** Rateia qualquer despesa configurada entre o lançamento e o próximo vencimento mensal. */
export function proratedExpenseTotal(expenses: Expense[], from: Date, to: Date) {
  const rangeStart = startOfDay(from);
  const rangeEndExclusive = startOfDay(to);
  rangeEndExclusive.setDate(rangeEndExclusive.getDate() + 1);

  return expenses.reduce((total, expense) => {
    const amount = Number(expense.amount);
    const occurredAt = startOfDay(parseDateValue(expense.occurred_at));
    if (!usesMonthlyAllocation(expense)) {
      return total + (occurredAt >= rangeStart && occurredAt < rangeEndExclusive ? amount : 0);
    }

    const dueAt = nextMonthlyDueDate(occurredAt);
    const overlapStart = new Date(Math.max(occurredAt.getTime(), rangeStart.getTime()));
    const overlapEnd = new Date(Math.min(dueAt.getTime(), rangeEndExclusive.getTime()));
    if (overlapEnd <= overlapStart) return total;
    const coveredDays = Math.round((dueAt.getTime() - occurredAt.getTime()) / 86400000);
    const overlapDays = Math.round((overlapEnd.getTime() - overlapStart.getTime()) / 86400000);
    return total + (amount / coveredDays) * overlapDays;
  }, 0);
}

export type FuelEfficiencySample = {
  liters: number;
  km: number | null;
};

/**
 * Consome o histórico de abastecimentos (mais recente primeiro) e devolve os
 * pares "tanque" para medir o consumo real do veículo: litros cheios +
 * quilômetros rodados desde o último abastecimento completo. Abastecimentos
 * parciais são somados ao tanque em andamento; odômetros zerados ou
 * inconsistentes (menores que a leitura anterior) reiniciam a amostra sem
 * contaminar a média.
 */
export function fuelEfficiencySamples(fuelings: Fueling[]): FuelEfficiencySample[] {
  const samples: FuelEfficiencySample[] = [];
  let pendingLiters = 0;
  let fullTankOdometer: number | null = null;

  for (const fueling of [...fuelings].sort(
    (a, b) => parseDateValue(b.occurred_at).getTime() - parseDateValue(a.occurred_at).getTime(),
  )) {
    const liters = Number(fueling.liters);
    if (!Number.isFinite(liters) || liters <= 0) continue;
    const rawOdometer = Number(fueling.odometer);
    const odometer = Number.isFinite(rawOdometer) && rawOdometer > 0 ? rawOdometer : null;

    if (fullTankOdometer != null && odometer != null && odometer >= fullTankOdometer) {
      samples.push({ liters: pendingLiters + liters, km: odometer - fullTankOdometer });
    } else if (odometer == null && fullTankOdometer != null) {
      // Leitura sem odômetro não fecha o tanque, mas ainda soma litros a ele.
      pendingLiters += liters;
      continue;
    }
    pendingLiters = 0;
    fullTankOdometer = odometer;
  }

  return samples.filter((sample) => sample.km != null && sample.km > 0);
}

/**
 * Eficiência média (km/L) observada nos abastecimentos. Exige pelo menos três
 * ciclos completos para não punir o cálculo com dados esparsos; caso contrário
 * retorna null e o perfil (fallback padrão) continua sendo a fonte do custo.
 */
export function measuredFuelEfficiency(fuelings: Fueling[]): number | null {
  const samples = fuelEfficiencySamples(fuelings);
  if (samples.length < 3) return null;
  const liters = samples.reduce((sum, sample) => sum + sample.liters, 0);
  const km = samples.reduce((sum, sample) => sum + (sample.km ?? 0), 0);
  if (liters <= 0 || km <= 0) return null;
  const efficiency = km / liters;
  // Faixa plausível para motos/veículos de entrega; fora disso é dado inválido.
  return efficiency >= 2 && efficiency <= 60 ? efficiency : null;
}

/** Custo estimado de combustível por quilômetro usando o consumo medido, quando confiável. */
export function measuredCostPerKm(fuelings: Fueling[]) {
  const efficiency = measuredFuelEfficiency(fuelings);
  return efficiency ? avgFuelPrice(fuelings) / efficiency : null;
}

export function inRange(iso: string, from: Date, to: Date) {
  const d = parseDateValue(iso).getTime();
  return d >= from.getTime() && d <= to.getTime();
}

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function startOfWeek(d = new Date()) {
  const start = startOfDay(d);
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  return start;
}

export function endOfWeek(d = new Date()) {
  const end = startOfWeek(d);
  end.setDate(end.getDate() + 6);
  return endOfDay(end);
}

export function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function endOfMonth(d = new Date()) {
  return endOfDay(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export type Summary = {
  revenue: number;
  fuelCost: number;
  otherCost: number;
  maintenanceCost: number;
  profit: number;
  distance: number;
  idleMin: number;
  workedMin: number;
  count: number;
  perKm: number;
  perHour: number;
};

export type ReportGranularity = "day" | "week" | "month";

export type ReportBreakdownRow = {
  key: string;
  from: Date;
  to: Date;
  revenue: number;
  fuelCost: number;
  otherCost: number;
  maintenanceCost: number;
  totalCost: number;
  profit: number;
  distance: number;
  workedMin: number;
  idleMin: number;
  count: number;
  revenuePerKm: number;
  totalMin: number;
  journeyMin: number;
  unassignedMin: number;
  pauseMin: number;
  profitPerHour: number;
  costPerKm: number;
};

/**
 * Consolida os lançamentos de caixa e a operação em dias, semanas civis ou meses.
 * Semanas começam na segunda-feira; custos permanecem no período em que foram pagos.
 */
export function reportBreakdown(
  deliveries: Delivery[],
  expenses: Expense[],
  fuelings: Fueling[],
  maintenances: Maintenance[],
  granularity: ReportGranularity,
  journeys: WorkJourney[] = [],
  now = new Date(),
  range?: { from: Date; to: Date },
): ReportBreakdownRow[] {
  type MutableRow = Omit<
    ReportBreakdownRow,
    | "totalCost"
    | "profit"
    | "revenuePerKm"
    | "profitPerHour"
    | "costPerKm"
    | "totalMin"
    | "journeyMin"
    | "unassignedMin"
    | "pauseMin"
  >;
  const rows = new Map<string, MutableRow>();

  const bucket = (value: string) => {
    const occurred = operationalDate(value);
    const from =
      granularity === "month"
        ? startOfMonth(occurred)
        : granularity === "week"
          ? startOfWeek(occurred)
          : startOfDay(occurred);
    const to =
      granularity === "month"
        ? endOfMonth(from)
        : granularity === "week"
          ? endOfWeek(from)
          : endOfDay(from);
    const key = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
    let row = rows.get(key);
    if (!row) {
      row = {
        key,
        from,
        to,
        revenue: 0,
        fuelCost: 0,
        otherCost: 0,
        maintenanceCost: 0,
        distance: 0,
        workedMin: 0,
        idleMin: 0,
        count: 0,
      };
      rows.set(key, row);
    }
    return row;
  };

  for (const delivery of deliveries) {
    // Cancelamentos ficam fora do financeiro, mas continuam no histórico.
    if (!isCountable(delivery)) continue;
    if (range && !filterByRange([delivery], (d) => d.occurred_at, range.from, range.to).length)
      continue;
    const row = bucket(delivery.occurred_at);
    row.revenue += Number(delivery.earnings) + Number(delivery.tip);
    row.distance += recordedDistanceKm(delivery.distance_km);
    row.workedMin += deliveryMinutes(delivery, now);
    row.idleMin += Number(delivery.idle_min);
    row.count += 1;
  }
  for (const expense of expenses) bucket(expense.occurred_at).otherCost += Number(expense.amount);
  for (const fueling of fuelings) bucket(fueling.occurred_at).fuelCost += Number(fueling.total);
  for (const maintenance of maintenances) {
    bucket(maintenance.performed_at).maintenanceCost += Number(maintenance.cost);
  }
  for (const journey of journeys) {
    const cursor = startOfDay(operationalDate(journey.started_at));
    const last = operationalDate(journey.ended_at ?? now.toISOString());
    while (cursor <= last) {
      bucket(
        `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`,
      );
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  // Routes may be open across midnight even when no journey was recorded on the next day.
  for (const delivery of deliveries) {
    if (!isCountable(delivery)) continue;
    const interval = deliveryInterval(delivery, now);
    if (!interval || interval[1] <= interval[0]) continue;
    const cursor = startOfDay(operationalDate(new Date(interval[0]).toISOString()));
    const last = operationalDate(new Date(interval[1] - 1).toISOString());
    while (cursor <= last) {
      bucket(
        `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`,
      );
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  return [...rows.values()]
    .map((row) => {
      const totalCost = row.fuelCost + row.otherCost + row.maintenanceCost;
      const profit = row.revenue - totalCost;
      // Convert civil São Paulo bucket boundaries back to instants before clipping elapsed time.
      const businessStart = new Date(`${row.key}T00:00:00-03:00`);
      const endKey = `${row.to.getFullYear()}-${String(row.to.getMonth() + 1).padStart(2, "0")}-${String(row.to.getDate()).padStart(2, "0")}`;
      const businessEnd = new Date(`${endKey}T23:59:59.999-03:00`);
      const time = operationTime(
        deliveries,
        journeys,
        range ? new Date(Math.max(businessStart.getTime(), range.from.getTime())) : businessStart,
        range ? new Date(Math.min(businessEnd.getTime(), range.to.getTime())) : businessEnd,
        now,
      );
      const totalHours = time.totalMin / 60;
      return {
        ...row,
        workedMin: time.deliveryMin,
        totalMin: time.totalMin,
        journeyMin: time.journeyMin,
        unassignedMin: time.unassignedMin,
        pauseMin: time.pauseMin,
        totalCost,
        profit,
        revenuePerKm: row.distance > 0 ? row.revenue / row.distance : 0,
        profitPerHour: totalHours > 0 ? profit / totalHours : 0,
        costPerKm: row.distance > 0 ? totalCost / row.distance : 0,
      };
    })
    .sort((a, b) => b.from.getTime() - a.from.getTime());
}

export function summarize(
  deliveries: Delivery[],
  expenses: Expense[],
  maintenances: Maintenance[],
  cpk: number,
): Summary {
  const counted = deliveries.filter(isCountable);
  const revenue = counted.reduce((s, d) => s + Number(d.earnings) + Number(d.tip), 0);
  const distance = counted.reduce((s, d) => s + recordedDistanceKm(d.distance_km), 0);
  const workedMin = counted.reduce((s, d) => s + deliveryMinutes(d), 0);
  const idleMin = counted.reduce((s, d) => s + Number(d.idle_min), 0);
  const fuelCost = distance * cpk;
  const otherCost = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const maintenanceCost = maintenances.reduce((s, m) => s + Number(m.cost), 0);
  const profit = revenue - fuelCost - otherCost - maintenanceCost;
  const hours = (workedMin + idleMin) / 60;
  return {
    revenue,
    fuelCost,
    otherCost,
    maintenanceCost,
    profit,
    distance,
    idleMin,
    workedMin,
    count: counted.length,
    perKm: distance > 0 ? revenue / distance : 0,
    perHour: hours > 0 ? revenue / hours : 0,
  };
}

/**
 * Builds the financial summary from the costs the user actually recorded.
 *
 * `summarize` intentionally estimates fuel consumption from the driven distance
 * for operational projections. Reports, however, must reconcile with the cash
 * entries in Financeiro, so fuel is the sum of the recorded fueling totals.
 */
export function summarizeRecordedCosts(
  deliveries: Delivery[],
  expenses: Expense[],
  maintenances: Maintenance[],
  fuelings: Fueling[],
): Summary {
  const summary = summarize(deliveries, expenses, maintenances, 0);
  const fuelCost = fuelings.reduce((sum, fueling) => sum + Number(fueling.total), 0);

  return {
    ...summary,
    fuelCost,
    profit: summary.revenue - fuelCost - summary.otherCost - summary.maintenanceCost,
  };
}

export function summarizeOperational(
  deliveries: Delivery[],
  expenses: Expense[],
  fuelCostPerKm: number,
  maintenanceCostPerKm: number,
  period?: {
    from: Date;
    to: Date;
    maintenanceCostPerDay?: number;
    maintenanceItems?: MaintenanceReserveItem[];
  },
): Summary {
  const summary = summarize(deliveries, [], [], fuelCostPerKm);
  const otherCost = period
    ? proratedExpenseTotal(expenses, period.from, period.to)
    : expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const maintenanceCost =
    summary.distance * maintenanceCostPerKm +
    (period?.maintenanceItems
      ? maintenanceCostByDay(period.maintenanceItems, period.from, period.to)
      : period
        ? calendarDays(period.from, period.to) * (period.maintenanceCostPerDay ?? 0)
        : 0);
  return {
    ...summary,
    otherCost,
    maintenanceCost,
    profit: summary.revenue - summary.fuelCost - otherCost - maintenanceCost,
  };
}

export function savedRevenueGoal(goals: Goal[], date = new Date()) {
  const key = monthKey(date);
  return [...goals]
    .filter((goal) => goal.month.slice(0, 7) <= key)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
}

export function currentRevenueTarget(
  goals: Goal[],
  profile: Profile | null | undefined,
  date = new Date(),
) {
  const monthlyGoal = savedRevenueGoal(goals, date);
  return monthlyGoal ? Number(monthlyGoal.revenue_target) : Number(profile?.monthly_goal ?? 0);
}

export function adaptiveDailyRevenueGoal(input: {
  deliveries: Pick<Delivery, "occurred_at" | "earnings" | "tip" | "status">[];
  goals: Goal[];
  profile: Profile | null | undefined;
  date?: Date;
}) {
  const { deliveries: allDeliveries, goals, profile } = input;
  // Entregas canceladas não compõem receita nem o padrão de trabalho aprendido.
  const deliveries = allDeliveries.filter(isCountable);
  const date = input.date ?? new Date();
  const monthTarget = currentRevenueTarget(goals, profile, date);
  const manualDailyGoal = Number(profile?.daily_goal ?? 0);
  // Override manual de folgas (0=domingo … 6=sábado): remove dias do padrão
  // aprendido mesmo que o histórico indique atividade neles.
  const restDays = new Set<number>(
    Array.isArray(profile?.rest_days) ? (profile?.rest_days ?? []) : [],
  );

  const emptyPlan = {
    target: manualDailyGoal,
    monthTarget: 0,
    revenueBeforeToday: 0,
    remainingBeforeToday: 0,
    remainingDaysIncludingToday: 0,
    usesWorkPattern: false,
    isPlannedWorkday: true,
    isAdjusted: false,
  };

  if (monthTarget <= 0) {
    return emptyPlan;
  }

  const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
  const todayStart = startOfDay(date);
  const revenueBeforeToday = deliveries
    .filter((d) => {
      const occurred = operationalDate(d.occurred_at);
      return occurred >= monthStart && occurred < todayStart;
    })
    .reduce((sum, d) => sum + Number(d.earnings) + Number(d.tip), 0);
  const remainingBeforeToday = Math.max(0, monthTarget - revenueBeforeToday);

  // Aprende a rotina usando os últimos 56 dias anteriores ao mês atual. O padrão
  // só é aplicado quando há histórico suficiente para não penalizar novos usuários.
  const historyStart = new Date(monthStart);
  historyStart.setDate(historyStart.getDate() - 56);
  const workedDates = new Map<string, number>();
  for (const delivery of deliveries) {
    const occurred = operationalDate(delivery.occurred_at);
    if (occurred < historyStart || occurred >= monthStart) continue;
    const key = `${occurred.getFullYear()}-${occurred.getMonth()}-${occurred.getDate()}`;
    workedDates.set(key, occurred.getDay());
  }

  const usesWorkPattern = workedDates.size >= 8;
  const weekdayFrequency = new Map<number, number>();
  for (const weekday of workedDates.values()) {
    weekdayFrequency.set(weekday, (weekdayFrequency.get(weekday) ?? 0) + 1);
  }
  const plannedWeekdays = new Set(
    [...weekdayFrequency.entries()]
      .filter(([, activeDays]) => activeDays >= 2)
      .map(([weekday]) => weekday)
      .filter((weekday) => !restDays.has(weekday)),
  );
  // Sem padrão aprendido, as folgas manuais ainda definem os dias planejados.
  const manualPlanWeekdays =
    restDays.size > 0 && restDays.size < 7
      ? new Set([0, 1, 2, 3, 4, 5, 6].filter((day) => !restDays.has(day)))
      : null;
  const effectivePattern =
    (usesWorkPattern && plannedWeekdays.size > 0) || manualPlanWeekdays !== null;
  const workdaySet =
    usesWorkPattern && plannedWeekdays.size > 0 ? plannedWeekdays : (manualPlanWeekdays ?? null);
  const monthEnd = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  let remainingDaysIncludingToday = 0;
  for (const cursor = startOfDay(date); cursor <= monthEnd; cursor.setDate(cursor.getDate() + 1)) {
    if (!workdaySet || workdaySet.has(cursor.getDay())) remainingDaysIncludingToday += 1;
  }
  remainingDaysIncludingToday = Math.max(1, remainingDaysIncludingToday);
  const adjustedTarget = remainingBeforeToday / remainingDaysIncludingToday;

  return {
    target: adjustedTarget,
    monthTarget,
    revenueBeforeToday,
    remainingBeforeToday,
    remainingDaysIncludingToday,
    usesWorkPattern: effectivePattern,
    isPlannedWorkday: !workdaySet || workdaySet.has(date.getDay()),
    isAdjusted: manualDailyGoal > 0 ? Math.abs(adjustedTarget - manualDailyGoal) >= 0.01 : true,
  };
}

/**
 * Projeção de data para concluir a meta mensal, baseada na média diária dos
 * dias efetivamente trabalhados no mês (receita contável / dias ativos).
 * Retorna null quando não há histórico suficiente ou a meta já foi batida.
 */
export function goalCompletionForecast(input: {
  deliveries: Pick<Delivery, "occurred_at" | "earnings" | "tip" | "status">[];
  monthTarget: number;
  date?: Date;
}): {
  remainingRevenue: number;
  averageDailyRevenue: number;
  estimatedDays: number;
  date: Date;
} | null {
  const date = input.date ?? new Date();
  if (input.monthTarget <= 0) return null;

  const key = monthKey(date);
  const monthDeliveries = input.deliveries.filter(
    (delivery) => isCountable(delivery) && monthKey(operationalDate(delivery.occurred_at)) === key,
  );
  const revenue = monthDeliveries.reduce(
    (sum, delivery) => sum + Number(delivery.earnings ?? 0) + Number(delivery.tip ?? 0),
    0,
  );
  const remainingRevenue = input.monthTarget - revenue;
  if (remainingRevenue <= 0) return null; // meta do mês já concluída

  const activeDates = new Set(
    monthDeliveries.map((delivery) => {
      const occurred = operationalDate(delivery.occurred_at);
      return `${occurred.getFullYear()}-${occurred.getMonth()}-${occurred.getDate()}`;
    }),
  );
  const activeDays = Math.max(1, activeDates.size);
  const averageDailyRevenue = revenue / activeDays;
  if (averageDailyRevenue <= 0) return null;

  const estimatedDays = Math.ceil(remainingRevenue / averageDailyRevenue);
  const estimate = startOfDay(date);
  estimate.setDate(estimate.getDate() + estimatedDays);
  return { remainingRevenue, averageDailyRevenue, estimatedDays, date: estimate };
}

export type GoalPerformanceAnalysis = {
  currentRevenue: number;
  projectedRevenue: number;
  previousAverageRevenue: number;
  changeVsPreviousPercent: number | null;
  bestWeekday: string | null;
  bestWeekdayAverage: number;
  suggestedRevenueTarget: number;
  completedMonths: number;
  suggestionBasis: "history" | "current" | "combined" | "insufficient";
  currentActiveDays: number;
};

const WEEKDAY_LABELS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Analisa somente meses civis concluídos e mantém o mês atual isolado na virada. */
export function goalPerformanceAnalysis(
  deliveries: Delivery[],
  date = new Date(),
): GoalPerformanceAnalysis {
  const currentKey = monthKey(date);
  const countable = deliveries.filter(isCountable);
  const currentMonthDeliveries = countable.filter(
    (delivery) =>
      monthKey(operationalDate(delivery.occurred_at)) === currentKey &&
      operationalDate(delivery.occurred_at).getTime() <= date.getTime(),
  );
  const currentRevenue = currentMonthDeliveries.reduce(
    (sum, delivery) => sum + Number(delivery.earnings) + Number(delivery.tip),
    0,
  );
  const elapsedDays = Math.max(1, date.getDate());
  const daysInCurrentMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const projectedRevenue = (currentRevenue / elapsedDays) * daysInCurrentMonth;

  const revenueByCompletedMonth = new Map<string, number>();
  const weekdayRevenue = new Map<number, { revenue: number; activeDates: Set<string> }>();
  for (const delivery of countable) {
    const occurred = operationalDate(delivery.occurred_at);
    const key = monthKey(occurred);
    if (key >= currentKey) continue;
    const revenue = Number(delivery.earnings) + Number(delivery.tip);
    revenueByCompletedMonth.set(key, (revenueByCompletedMonth.get(key) ?? 0) + revenue);
    const weekday = occurred.getDay();
    const item = weekdayRevenue.get(weekday) ?? { revenue: 0, activeDates: new Set<string>() };
    item.revenue += revenue;
    item.activeDates.add(`${occurred.getFullYear()}-${occurred.getMonth()}-${occurred.getDate()}`);
    weekdayRevenue.set(weekday, item);
  }

  const recentMonths = [...revenueByCompletedMonth.entries()]
    .filter(([, revenue]) => revenue > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-3);
  const previousAverageRevenue = recentMonths.length
    ? recentMonths.reduce((sum, [, revenue]) => sum + revenue, 0) / recentMonths.length
    : 0;
  const comparisonRevenue = projectedRevenue || currentRevenue;
  const changeVsPreviousPercent =
    previousAverageRevenue > 0
      ? ((comparisonRevenue - previousAverageRevenue) / previousAverageRevenue) * 100
      : null;

  const bestWeekdayEntry = [...weekdayRevenue.entries()]
    .map(([weekday, item]) => ({
      weekday,
      average: item.activeDates.size ? item.revenue / item.activeDates.size : 0,
    }))
    .sort((a, b) => b.average - a.average)[0];
  const targetMonthDays = daysInCurrentMonth;
  const historicalDailyAverage = recentMonths.length
    ? recentMonths.reduce((sum, [key, revenue]) => {
        const [year, month] = key.split("-").map(Number);
        const days = new Date(year ?? date.getFullYear(), month ?? 1, 0).getDate();
        return sum + revenue / days;
      }, 0) / recentMonths.length
    : 0;

  const currentActiveDays = new Set(
    currentMonthDeliveries.map((d) => {
      const at = operationalDate(d.occurred_at);
      return `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
    }),
  ).size;
  const enoughCurrentData = currentActiveDays >= 8 && elapsedDays >= 8;
  const historicalProjection = historicalDailyAverage * targetMonthDays;
  const suggestionBasis = enoughCurrentData
    ? historicalProjection > 0
      ? "combined"
      : "current"
    : historicalProjection > 0
      ? "history"
      : "insufficient";
  const feasibleRevenue = enoughCurrentData
    ? historicalProjection > 0
      ? (historicalProjection + projectedRevenue) / 2
      : projectedRevenue
    : historicalProjection;

  return {
    currentRevenue,
    projectedRevenue,
    previousAverageRevenue,
    changeVsPreviousPercent,
    bestWeekday: bestWeekdayEntry ? (WEEKDAY_LABELS[bestWeekdayEntry.weekday] ?? null) : null,
    bestWeekdayAverage: bestWeekdayEntry?.average ?? 0,
    suggestedRevenueTarget: Math.round(feasibleRevenue),
    suggestionBasis,
    currentActiveDays,
    completedMonths: recentMonths.length,
  };
}

export function byApp(deliveries: Delivery[], cpk: number) {
  const map = new Map<string, { app: string; revenue: number; km: number; count: number }>();
  for (const d of deliveries) {
    if (!isCountable(d)) continue;
    const cur = map.get(d.app_name) ?? { app: d.app_name, revenue: 0, km: 0, count: 0 };
    cur.revenue += Number(d.earnings) + Number(d.tip);
    cur.km += recordedDistanceKm(d.distance_km);
    cur.count += 1;
    map.set(d.app_name, cur);
  }
  return [...map.values()]
    .map((r) => ({ ...r, profit: r.revenue - r.km * cpk, perKm: r.km ? r.revenue / r.km : 0 }))
    .sort((a, b) => b.profit - a.profit);
}

export function byMonth(deliveries: Delivery[], expenses: Expense[], cpk: number) {
  const map = new Map<
    string,
    { month: string; revenue: number; km: number; cost: number; count: number }
  >();
  const ensure = (key: string) => {
    const cur = map.get(key) ?? { month: key, revenue: 0, km: 0, cost: 0, count: 0 };
    map.set(key, cur);
    return cur;
  };
  for (const d of deliveries) {
    if (!isCountable(d)) continue;
    const cur = ensure(monthKey(new Date(d.occurred_at)));
    cur.revenue += Number(d.earnings) + Number(d.tip);
    cur.km += recordedDistanceKm(d.distance_km);
    cur.count += 1;
  }

  for (const e of expenses) {
    const occurredAt = parseDateValue(e.occurred_at);
    ensure(monthKey(occurredAt));
    if (usesMonthlyAllocation(e)) {
      const finalCoveredDay = nextMonthlyDueDate(occurredAt);
      finalCoveredDay.setDate(finalCoveredDay.getDate() - 1);
      ensure(monthKey(finalCoveredDay));
    }
  }
  for (const current of map.values()) {
    const [year, month] = current.month.split("-").map(Number);
    const from = new Date(year!, month! - 1, 1);
    const to = endOfMonth(from);
    current.cost = proratedExpenseTotal(expenses, from, to);
  }
  return [...map.values()]
    .map((m) => ({ ...m, profit: m.revenue - m.km * cpk - m.cost }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export function byMonthRecordedCosts(
  deliveries: Delivery[],
  expenses: Expense[],
  fuelings: Fueling[],
  maintenances: Maintenance[],
) {
  const map = new Map<
    string,
    { month: string; revenue: number; km: number; cost: number; count: number }
  >();
  const ensure = (key: string) => {
    const current = map.get(key) ?? { month: key, revenue: 0, km: 0, cost: 0, count: 0 };
    map.set(key, current);
    return current;
  };

  for (const delivery of deliveries) {
    if (!isCountable(delivery)) continue;
    const current = ensure(monthKey(new Date(delivery.occurred_at)));
    current.revenue += Number(delivery.earnings) + Number(delivery.tip);
    current.km += recordedDistanceKm(delivery.distance_km);
    current.count += 1;
  }
  for (const expense of expenses) {
    ensure(monthKey(parseDateValue(expense.occurred_at))).cost += Number(expense.amount);
  }
  for (const fueling of fuelings) {
    ensure(monthKey(new Date(fueling.occurred_at))).cost += Number(fueling.total);
  }
  for (const maintenance of maintenances) {
    ensure(monthKey(parseDateValue(maintenance.performed_at))).cost += Number(maintenance.cost);
  }

  return [...map.values()]
    .map((month) => ({ ...month, profit: month.revenue - month.cost }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export function heatmap(deliveries: Delivery[]) {
  const grid: number[][] = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const d of deliveries) {
    if (!isCountable(d)) continue;
    const date = new Date(d.occurred_at);
    grid[date.getDay()]![date.getHours()] =
      (grid[date.getDay()]![date.getHours()] ?? 0) + Number(d.earnings) + Number(d.tip);
  }
  const max = Math.max(...grid.flat(), 1);
  return { grid, max };
}

export const PERIODS = [
  { key: "1", label: "Hoje", days: 1, monthOffset: null },
  { key: "7", label: "Semanal", days: 7, monthOffset: null },
  { key: "15", label: "Quinzenal", days: 15, monthOffset: null },
  { key: "month", label: "Mês atual", days: 0, monthOffset: 0 },
  { key: "prev-month", label: "Mês anterior", days: 0, monthOffset: -1 },
  { key: "all", label: "Tudo", days: 0, monthOffset: null },
] as const;

export type Period = (typeof PERIODS)[number];

/** Mês civil completo (1º dia até o último dia), com deslocamento em meses. */
export function monthRange(offset = 0, now = new Date()) {
  const ref = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return { from: startOfMonth(ref), to: endOfMonth(ref) };
}

export function periodRange(period: Period | undefined, now = new Date()) {
  if (!period) return { from: startOfDay(now), to: endOfDay(now) };
  if (period.key === "7") return calendarWeekRange(now);
  if (period.monthOffset !== null) {
    const { from, to } = monthRange(period.monthOffset, now);
    // Mês atual não deve projetar datas futuras no filtro.
    return { from, to: period.monthOffset === 0 ? endOfDay(now) : to };
  }
  const to = endOfDay(now);
  const from = period.days
    ? startOfDay(new Date(now.getTime() - (period.days - 1) * 86400000))
    : new Date(0);
  return { from, to };
}

export function filterByPeriod<T>(items: T[], key: (item: T) => string, period: Period) {
  const { from, to } = periodRange(period);
  return items.filter((i) => inRange(key(i), from, to));
}

export function filterByRange<T>(items: T[], key: (item: T) => string, from: Date, to: Date) {
  return items.filter((i) => inRange(key(i), from, to));
}

export function costsByCategory(expenses: Expense[]) {
  const map = new Map<string, number>();
  for (const e of expenses) map.set(e.category, (map.get(e.category) ?? 0) + Number(e.amount));
  return [...map.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
}

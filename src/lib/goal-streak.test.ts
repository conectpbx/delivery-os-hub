import assert from "node:assert/strict";
import test from "node:test";
import { goalDailyStreak, revenueByBusinessDay } from "./goal-streak";
import { goalCompletionForecast } from "./metrics";

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T12:00:00-03:00`;

function delivery(
  dayNum: number,
  earnings: number,
  status: "concluida" | "cancelada" = "concluida",
) {
  return {
    occurred_at: day(dayNum),
    earnings,
    tip: 0,
    status,
  } as const;
}

test("revenueByBusinessDay exclui entregas canceladas e soma gorjetas", () => {
  const totals = revenueByBusinessDay([
    delivery(20, 100),
    delivery(20, 50),
    delivery(20, 999, "cancelada"),
  ]);
  assert.equal(totals.get("2026-12-20"), 150);
});

test("streak conta dias consecutivos batendo a meta a partir de ontem", () => {
  const now = new Date(day(21)); // hoje ainda em andamento não quebra streak
  const deliveries = [delivery(18, 250), delivery(19, 300), delivery(20, 220)];
  const streak = goalDailyStreak({ deliveries, dailyTarget: 200, now });
  assert.equal(streak.current, 3);
  assert.equal(streak.todayReached, false);
});

test("streak interrompe no dia trabalhado abaixo da meta", () => {
  const now = new Date(day(21));
  const deliveries = [delivery(18, 250), delivery(19, 90), delivery(20, 220)];
  assert.equal(goalDailyStreak({ deliveries, dailyTarget: 200, now }).current, 1);
});

test("hoje concluído soma ao streak", () => {
  const now = new Date(day(21));
  const deliveries = [delivery(20, 220), delivery(21, 240)];
  const streak = goalDailyStreak({ deliveries, dailyTarget: 200, now });
  assert.equal(streak.todayReached, true);
  assert.equal(streak.current, 2);
});

test("streak retorna zero sem meta configurada", () => {
  assert.equal(goalDailyStreak({ deliveries: [], dailyTarget: 0 }).current, 0);
});

const forecastDeliveries = [delivery(1, 400), delivery(2, 600), delivery(3, 500, "cancelada")];

test("projeção estima data pela média dos dias ativos, ignorando canceladas", () => {
  const forecast = goalCompletionForecast({
    deliveries: forecastDeliveries,
    monthTarget: 2000,
    date: new Date(day(3)),
  });
  assert.notEqual(forecast, null);
  // 1000 feitos em 2 dias ativos -> 500/dia; faltam 1000 -> mais 2 dias -> dia 5
  assert.equal(forecast?.averageDailyRevenue, 500);
  assert.equal(forecast?.remainingRevenue, 1000);
  assert.equal(forecast?.estimatedDays, 2);
  assert.equal(forecast?.date.getDate(), 5);
});

test("projeção retorna null quando a meta do mês já foi batida", () => {
  assert.equal(
    goalCompletionForecast({
      deliveries: forecastDeliveries,
      monthTarget: 900,
      date: new Date(day(3)),
    }),
    null,
  );
});

test("projeção retorna null sem meta mensal", () => {
  assert.equal(
    goalCompletionForecast({
      deliveries: forecastDeliveries,
      monthTarget: 0,
      date: new Date(day(3)),
    }),
    null,
  );
});

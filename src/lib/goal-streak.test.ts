import { describe, expect, it } from "vitest";
import { goalDailyStreak, revenueByBusinessDay } from "./goal-streak";
import { goalCompletionForecast } from "./metrics";

const DAY = "2026-12-%02dT12:00:00-03:00";
const day = (n: number) => DAY.replace("%02", String(n).padStart(2, "0"));

function delivery(dayNum: number, earnings: number, status: "concluida" | "cancelada" = "concluida") {
  return {
    occurred_at: day(dayNum),
    earnings,
    tip: 0,
    status,
  } as const;
}

describe("revenueByBusinessDay", () => {
  it("exclui entregas canceladas e soma gorjetas", () => {
    const totals = revenueByBusinessDay([
      delivery(20, 100),
      delivery(20, 50),
      delivery(20, 999, "cancelada"),
    ]);
    expect(totals.get("2026-12-20")).toBe(150);
  });
});

describe("goalDailyStreak", () => {
  it("conta dias consecutivos batendo a meta a partir de ontem", () => {
    const now = new Date(day(21)); // hoje ainda em andamento não quebra streak
    const deliveries = [delivery(18, 250), delivery(19, 300), delivery(20, 220)];
    const streak = goalDailyStreak({ deliveries, dailyTarget: 200, now });
    expect(streak.current).toBe(3);
    expect(streak.todayReached).toBe(false);
  });

  it("interrompe no dia trabalhado abaixo da meta", () => {
    const now = new Date(day(21));
    const deliveries = [delivery(18, 250), delivery(19, 90), delivery(20, 220)];
    expect(goalDailyStreak({ deliveries, dailyTarget: 200, now }).current).toBe(1);
  });

  it("hoje concluído soma ao streak", () => {
    const now = new Date(day(21));
    const deliveries = [delivery(20, 220), delivery(21, 240)];
    const streak = goalDailyStreak({ deliveries, dailyTarget: 200, now });
    expect(streak.todayReached).toBe(true);
    expect(streak.current).toBe(2);
  });

  it("retorna zero sem meta configurada", () => {
    expect(goalDailyStreak({ deliveries: [], dailyTarget: 0 }).current).toBe(0);
  });
});

describe("goalCompletionForecast", () => {
  const deliveries = [delivery(1, 400), delivery(2, 600), delivery(3, 500, "cancelada")];

  it("projeta data pela média dos dias ativos, ignorando canceladas", () => {
    const forecast = goalCompletionForecast({
      deliveries,
      monthTarget: 2000,
      date: new Date(day(3)),
    });
    expect(forecast).not.toBeNull();
    // 1000 feitos em 2 dias ativos -> 500/dia; faltam 1000 -> mais 2 dias -> dia 5
    expect(forecast?.averageDailyRevenue).toBe(500);
    expect(forecast?.remainingRevenue).toBe(1000);
    expect(forecast?.estimatedDays).toBe(2);
    expect(forecast?.date.getDate()).toBe(5);
  });

  it("retorna null quando a meta do mês já foi batida", () => {
    expect(
      goalCompletionForecast({ deliveries, monthTarget: 900, date: new Date(day(3)) }),
    ).toBeNull();
  });

  it("retorna null sem meta mensal", () => {
    expect(
      goalCompletionForecast({ deliveries, monthTarget: 0, date: new Date(day(3)) }),
    ).toBeNull();
  });
});

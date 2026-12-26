import { presetDates } from "@/lib/period-dates";
import { changePeriodDate } from "@/lib/form-values";
import { useMemo, useState } from "react";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { endOfDay, PERIODS, startOfDay, type Period } from "@/lib/metrics";
import { parseDateValue } from "@/lib/format";
import { useCalendarNow } from "@/hooks/useCalendarNow";

const prettyDate = (s: string) => parseDateValue(s).toLocaleDateString("pt-BR");

export type PeriodSelection = {
  key: string;
  label: string;
  from: string;
  to: string;
  fromDate: Date;
  toDate: Date;
  setPreset: (p: Period) => void;
  setFrom: (v: string) => void;
  setTo: (v: string) => void;
  /** Abre o painel de datas personalizadas sem alterar o intervalo atual. */
  openCustom: () => void;
};

export function usePeriodSelection(defaultIndex = 0): PeriodSelection {
  const initial = PERIODS[defaultIndex] ?? PERIODS[0]!;
  const now = useCalendarNow();
  const [state, setState] = useState(() => ({
    key: initial.key as string,
    customDates: presetDates(initial),
  }));

  return useMemo(() => {
    const preset = PERIODS.find((p) => p.key === state.key);
    const dates = preset ? presetDates(preset, now) : state.customDates;
    const label =
      preset && state.key !== "custom"
        ? preset.label
        : `${prettyDate(dates.from)} — ${prettyDate(dates.to)}`;
    const setFrom = (v: string) =>
      setState((s) => ({
        key: "custom",
        customDates: changePeriodDate(dates, "from", v),
      }));
    return {
      key: state.key,
      label,
      from: dates.from,
      to: dates.to,
      fromDate: startOfDay(parseDateValue(dates.from)),
      toDate: endOfDay(parseDateValue(dates.to)),
      setPreset: (p: Period) =>
        setState((s) => ({ ...s, key: p.key, customDates: presetDates(p, now) })),
      setFrom,
      setTo: (v: string) =>
        setState((s) => ({
          key: "custom",
          customDates: changePeriodDate(dates, "to", v),
        })),
      // Abre o painel de datas sem regravar o intervalo já selecionado.
      openCustom: () =>
        setState((s) => (s.key === "custom" ? s : { ...s, key: "custom" })),
    };
  }, [now, state]);
}

export function PeriodFilter({ selection }: { selection: PeriodSelection }) {
  return (
    <div className="flex w-full min-w-0 items-center gap-2">
      <div
        role="group"
        aria-label="Selecionar período"
        className="flex w-full min-w-0 gap-1 overflow-x-auto rounded-lg bg-muted p-1"
      >
        {PERIODS.map((p) => (
          <Button
            key={p.key}
            size="sm"
            aria-pressed={selection.key === p.key}
            variant={selection.key === p.key ? "default" : "ghost"}
            className="min-h-11 shrink-0 px-3 text-xs"
            onClick={() => selection.setPreset(p)}
          >
            {p.label}
          </Button>
        ))}
        <Button
          size="sm"
          aria-pressed={selection.key === "custom"}
          variant={selection.key === "custom" ? "default" : "ghost"}
          className="min-h-11 shrink-0 px-3 text-xs"
          onClick={selection.openCustom}
        >
          Personalizado
        </Button>
      </div>
    </div>
  );
}

export function PeriodSummary({ selection }: { selection: PeriodSelection }) {
  return (
    <details open={selection.key === "custom"} className="surface-card mt-3 min-w-0 p-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm font-medium [&::-webkit-details-marker]:hidden">
        <span className="inline-flex max-w-full flex-wrap items-center gap-2 align-middle">
          <CalendarRange className="size-4 shrink-0 text-primary" />
          <span>
            {prettyDate(selection.from)} até {prettyDate(selection.to)}
          </span>
          <span className="text-xs font-normal text-muted-foreground">Ajustar datas</span>
        </span>
      </summary>
      <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-border pt-3">
        <label className="min-w-0 flex-1 text-xs text-muted-foreground">
          Início
          <Input
            type="date"
            value={selection.from}
            max={selection.to || undefined}
            onChange={(event) => selection.setFrom(event.target.value)}
            className="mt-1 min-h-11 w-full min-w-0 text-base"
          />
        </label>
        <label className="min-w-0 flex-1 text-xs text-muted-foreground">
          Fim
          <Input
            type="date"
            value={selection.to}
            min={selection.from || undefined}
            onChange={(event) => selection.setTo(event.target.value)}
            className="mt-1 min-h-11 w-full min-w-0 text-base"
          />
        </label>
      </div>
    </details>
  );
}

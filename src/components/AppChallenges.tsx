import { challengeIsFinished } from "@/lib/goals-visibility";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAppChallenges, useApps, useDeliveries, type Delivery } from "@/lib/data";
import {
  challengeProgress,
  challengeSchema,
  challengeTargetLabel,
  normalizedApp,
  type AppChallenge,
  type ChallengeMetric,
} from "@/lib/app-challenges";
import { useSaveChallenge } from "@/lib/use-app-challenges";
import { useCalendarNow } from "@/hooks/useCalendarNow";
import { brl, dateTimeLabel, dec, localDateValue, num } from "@/lib/format";
import { EmptyState, SectionCard } from "./ui-kit";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Progress } from "./ui/progress";

const initialForm = () => ({
  app_name: "",
  title: "",
  start: localDateValue(),
  end: localDateValue(),
  metric: "deliveries" as ChallengeMetric,
  target: "",
  reward: "",
  auto_receive: true,
});
const localDateTime = (date: Date) =>
  `${localDateValue(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

/** Atalhos prontos para desafios que valem para o dia ou períodos comuns. */
const QUICK_CHALLENGES = [
  {
    key: "day",
    label: "Entrega do dia",
    description: "Válido para hoje: basta 1 entrega concluída, sem meta de quantidade ou receita.",
    endDays: 0,
    metric: "any_delivery" as ChallengeMetric,
    title: "Faça ao menos 1 entrega hoje",
  },
  {
    key: "week",
    label: "Semana cheia",
    description: "7 entregas no aplicativo entre hoje e o próximo domingo.",
    endDays: 7,
    metric: "deliveries" as ChallengeMetric,
    title: "Complete 7 entregas nesta semana",
  },
  {
    key: "month",
    label: "Meta do mês",
    description: "R$ 500 em receitas do aplicativo até o fim do mês.",
    endDays: -1,
    metric: "revenue" as ChallengeMetric,
    title: "Fature R$ 500 neste mês",
  },
];
/** endDays: 0 = hoje, -1 = fim do mês, N = próximo domingo (sempre data futura). */
const quickEnd = (endDays: number) => {
  const now = new Date();
  if (endDays === -1) return new Date(now.getFullYear(), now.getMonth() + 1, 0);
  if (endDays > 0) {
    const date = new Date(now);
    date.setDate(date.getDate() + ((7 - date.getDay()) % 7 || 7));
    return date;
  }
  return now;
};

export function AppChallenges() {
  const challenges = useAppChallenges();
  const deliveries = useDeliveries();
  const apps = useApps();
  const mutation = useSaveChallenge();
  const calendarNow = useCalendarNow();
  const now = new Date(Math.max(calendarNow.getTime(), Date.now()));
  const [form, setForm] = useState(initialForm);
  const [showFinished, setShowFinished] = useState(false);
  const [editing, setEditing] = useState<string | undefined>();
  const [receipt, setReceipt] = useState(() => localDateTime(new Date()));
  const appNames = useMemo(
    () =>
      [
        ...new Set([
          ...(apps.data ?? []).map((a) => a.name),
          ...(deliveries.data ?? []).map((d) => d.app_name),
        ]),
      ]
        .filter(Boolean)
        .sort(),
    [apps.data, deliveries.data],
  );
  const deliveriesByApp = useMemo(() => {
    const groups = new Map<string, Delivery[]>();
    for (const delivery of deliveries.data ?? []) {
      const key = normalizedApp(delivery.app_name ?? "");
      const rows = groups.get(key) ?? [];
      rows.push(delivery);
      groups.set(key, rows);
    }
    return groups;
  }, [deliveries.data]);
  const progressRows = (challenges.data ?? []).map((challenge) => {
    const progress = challengeProgress(
      challenge,
      deliveriesByApp.get(normalizedApp(challenge.app_name)) ?? [],
      now,
    );
    return {
      challenge,
      progress,
      finished: challengeIsFinished(challenge, progress.achieved, now),
    };
  });
  const finishedCount = progressRows.filter((row) => row.finished).length;
  const pendingReceipts = progressRows.filter(
    ({ challenge, progress }) => progress.achieved && !challenge.received_at,
  ).length;
  const visibleRows = progressRows.filter((row) => row.finished === showFinished);
  const change = (key: keyof typeof form, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  const reset = () => {
    setForm(initialForm());
    setEditing(undefined);
  };
  const edit = (c: AppChallenge) => {
    setEditing(c.id);
    setForm({
      app_name: c.app_name,
      title: c.title,
      start: localDateValue(new Date(c.starts_at)),
      end: localDateValue(new Date(c.ends_at)),
      metric: c.metric,
      target: String(c.target),
      reward: String(c.reward),
      auto_receive: c.auto_receive ?? false,
    });
  };
  const applyQuick = (quick: (typeof QUICK_CHALLENGES)[number]) => {
    setEditing(undefined);
    setForm((f) => ({
      ...f,
      title: quick.title,
      metric: quick.metric,
      start: localDateValue(),
      end: localDateValue(quickEnd(quick.endDays)),
      target: quick.metric === "revenue" ? f.target : "1",
    }));
  };
  const run = async (action: Parameters<typeof mutation.mutateAsync>[0]) => {
    try {
      await mutation.mutateAsync(action);
      toast.success("Desafio atualizado");
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar. Verifique a conexão e a configuração dos desafios.",
      );
      return false;
    }
  };
  return (
    <SectionCard
      className="mt-4"
      title="Desafios e bonificações por aplicativo"
      description="Ao atingir a meta, a bonificação automática é incluída uma única vez na receita e no lucro."
    >
      {challenges.isError ? (
        <div role="alert" className="rounded-lg border border-destructive p-3 text-sm">
          Não foi possível carregar os desafios. Verifique a conexão. Se o problema persistir,
          contate a administração.{" "}
          <Button size="sm" variant="outline" onClick={() => void challenges.refetch()}>
            Tentar novamente
          </Button>
        </div>
      ) : (
        <>
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!form.start || !form.end) return;
              const parsed = challengeSchema.safeParse({
                auto_receive: form.auto_receive,
                app_name: form.app_name,
                title: form.title,
                starts_at: new Date(`${form.start}T00:00:00`).toISOString(),
                ends_at: new Date(`${form.end}T23:59:59.999`).toISOString(),
                metric: form.metric,
                target: dec(form.target),
                reward: Math.round(dec(form.reward) * 100) / 100,
              });
              if (!parsed.success) {
                toast.error(parsed.error.issues[0]?.message ?? "Confira os campos");
                return;
              }
              if (await run({ kind: "save", id: editing, values: parsed.data })) reset();
            }}
          >
            <label className="space-y-1 text-sm">
              Aplicativo
              <Input
                required
                maxLength={100}
                list="challenge-apps"
                value={form.app_name}
                onChange={(e) => change("app_name", e.target.value)}
              />
            </label>
            <datalist id="challenge-apps">
              {appNames.map((app) => (
                <option key={app} value={app} />
              ))}
            </datalist>
            <label className="space-y-1 text-sm">
              Descrição do desafio
              <Input
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => change("title", e.target.value)}
                placeholder="Ex.: Complete 30 entregas"
              />
            </label>
            <label className="space-y-1 text-sm">
              Tipo de meta
              <select
                className="flex h-10 w-full rounded-md border border-input bg-background px-3"
                value={form.metric}
                onChange={(e) => {
                  const metric = e.target.value as ChallengeMetric;
                  setForm((f) => ({
                    ...f,
                    metric,
                    target: metric === "any_delivery" ? "1" : f.target,
                  }));
                }}
              >
                <option value="deliveries">Quantidade de entregas</option>
                <option value="revenue">Receita de entregas (R$)</option>
                <option value="any_delivery">Válido para o dia — 1 entrega (sem quantidade/receita)</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              Início
              <Input
                required
                type="date"
                value={form.start}
                onChange={(e) => change("start", e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              Fim (inclusive)
              <Input
                required
                type="date"
                min={form.start}
                value={form.end}
                onChange={(e) => change("end", e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              {form.metric === "deliveries"
                ? "Quantidade necessária"
                : form.metric === "revenue"
                  ? "Receita necessária (R$)"
                  : "Entregas necessárias no período"}
              <Input
                required
                inputMode="decimal"
                disabled={form.metric === "any_delivery"}
                value={form.target}
                onChange={(e) => change("target", e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              Bonificação prevista (R$)
              <Input
                required
                inputMode="decimal"
                value={form.reward}
                onChange={(e) => change("reward", e.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.auto_receive}
                onChange={(e) => setForm((f) => ({ ...f, auto_receive: e.target.checked }))}
              />
              Creditar automaticamente ao atingir a meta
            </label>
            <div className="flex items-end gap-2">
              <Button disabled={mutation.isPending || challenges.isPending} type="submit">
                {mutation.isPending
                  ? "Salvando…"
                  : editing
                    ? "Salvar alteração"
                    : "Cadastrar desafio"}
              </Button>
              {editing && (
                <Button variant="outline" type="button" onClick={reset}>
                  Cancelar
                </Button>
              )}
            </div>
          </form>
          <div role="group" aria-label="Atalhos de desafios" className="mt-3 flex flex-wrap gap-2">
            {QUICK_CHALLENGES.map((quick) => (
              <Button
                key={quick.key}
                type="button"
                size="sm"
                variant="outline"
                title={quick.description}
                onClick={() => applyQuick(quick)}
              >
                {quick.label}
              </Button>
            ))}
          </div>
          <p className="my-3 text-xs text-muted-foreground">
            O progresso usa o aplicativo e as datas das entregas concluídas, incluindo gratificações
            do cliente em metas de receita. No tipo “válido para o dia”, basta 1 entrega concluída
            no período, independentemente da quantidade ou da receita. Regras adicionais da
            plataforma (aceitação, região, horário) devem ser conferidas no aplicativo de origem.
            Cadastre somente bonificações que ainda não estejam incluídas no valor das entregas. O
            crédito automático é registrado na data da validação pelo servidor, após sincronizar as
            entregas. Ele não confirma um pagamento realizado pelo aplicativo. Desmarque a automação
            para confirmar manualmente.
          </p>
          <div
            role="group"
            aria-label="Visibilidade dos desafios"
            className="my-3 flex flex-wrap gap-2"
          >
            <Button
              type="button"
              className="min-h-11"
              variant={!showFinished ? "default" : "outline"}
              aria-pressed={!showFinished}
              onClick={() => setShowFinished(false)}
            >
              Em andamento ({progressRows.length - finishedCount})
            </Button>
            <Button
              type="button"
              className="min-h-11"
              variant={showFinished ? "default" : "outline"}
              aria-pressed={showFinished}
              onClick={() => setShowFinished(true)}
            >
              Finalizados ({finishedCount})
            </Button>
          </div>
          {pendingReceipts > 0 && !showFinished && (
            <p role="status" className="mb-3 text-sm text-muted-foreground">
              {pendingReceipts} bonificação(ões) conquistada(s) aguardando confirmação ou validação.{" "}
              <Button
                type="button"
                variant="link"
                className="min-h-11"
                onClick={() => setShowFinished(true)}
              >
                Ver bonificações pendentes
              </Button>
            </p>
          )}
          {challenges.isPending ? (
            <p role="status">Carregando desafios…</p>
          ) : !visibleRows.length ? (
            <EmptyState>
              {showFinished
                ? "Nenhum desafio finalizado."
                : "Nenhum desafio em andamento. Consulte os finalizados ou cadastre um novo."}
            </EmptyState>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {visibleRows.map(({ challenge: c, progress }) => {
                return (
                  <article key={c.id} className="rounded-lg border border-border p-4">
                    <div className="flex justify-between gap-3">
                      <h3 className="font-semibold">{c.title}</h3>
                      <span className="text-sm font-medium">{progress.status}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {c.app_name} · {challengeTargetLabel(c)} · {dateTimeLabel(c.starts_at)} a{" "}
                      {dateTimeLabel(c.ends_at)}
                    </p>
                    <p className="my-2 text-sm">
                      {c.metric === "revenue"
                        ? `${brl(progress.value)} / ${brl(Number(c.target))}`
                        : c.metric === "any_delivery"
                          ? progress.achieved
                            ? "1 / 1 entrega no período — desafio do dia concluído"
                            : "0 / 1 entrega no período (qualquer quantidade ou receita)"
                          : `${progress.value} / ${c.target} entregas`}{" "}
                      · {num(progress.percent, 0)}%
                    </p>
                    <Progress value={progress.percent} aria-label={`Progresso de ${c.title}`} />
                    <p className="mt-2 text-xs text-muted-foreground">
                      {c.auto_receive ? "Crédito automático ativado" : "Recebimento manual"}
                    </p>
                    <p className="mt-3 text-sm">
                      Bonificação: <strong>{brl(Number(c.reward))}</strong>
                      {c.received_at
                        ? ` · creditada em ${dateTimeLabel(c.received_at)}`
                        : " · ainda não incluída na receita"}
                    </p>
                    {c.auto_receive && !c.received_at && progress.achieved && (
                      <p role="status" className="mt-2 text-sm text-muted-foreground">
                        Meta atingida. Aguardando validação do crédito pelo servidor.
                      </p>
                    )}
                    {deliveries.isPending && <p role="status">Atualizando progresso…</p>}
                    {deliveries.isError && (
                      <p role="alert" className="mt-2 text-sm text-destructive">
                        Não foi possível atualizar as entregas. Confira o progresso antes de
                        receber.
                      </p>
                    )}
                    <div className="no-print mt-3 flex flex-wrap items-end gap-2">
                      {c.received_at ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={mutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                "Estornar o recebimento? O valor será retirado da receita, mantendo o desafio e desativando seu crédito automático.",
                              )
                            )
                              void run({ kind: "reverse", challenge: c });
                          }}
                        >
                          Estornar recebimento
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={mutation.isPending}
                            onClick={() => edit(c)}
                          >
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={mutation.isPending}
                            onClick={() => {
                              if (window.confirm("Excluir este desafio sem recebimento?"))
                                void run({ kind: "delete", id: c.id });
                            }}
                          >
                            Excluir
                          </Button>
                          {progress.achieved && !c.auto_receive && (
                            <>
                              <label className="text-xs">
                                Recebido em
                                <Input
                                  aria-label={`Data de recebimento de ${c.title}`}
                                  type="datetime-local"
                                  value={receipt}
                                  min={localDateTime(new Date(c.starts_at))}
                                  max={localDateTime(new Date())}
                                  onChange={(e) => setReceipt(e.target.value)}
                                />
                              </label>
                              <Button
                                size="sm"
                                disabled={
                                  mutation.isPending ||
                                  deliveries.isPending ||
                                  deliveries.isFetching ||
                                  deliveries.isError ||
                                  !receipt
                                }
                                onClick={() => {
                                  if (
                                    receipt &&
                                    window.confirm(
                                      "Confirma que esta bonificação foi recebida e não está incluída nas entregas?",
                                    )
                                  )
                                    void run({
                                      kind: "receive",
                                      challenge: c,
                                      at: new Date(receipt).toISOString(),
                                    });
                                }}
                              >
                                Confirmar recebimento
                              </Button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </SectionCard>
  );
}

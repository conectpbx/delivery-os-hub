import { completionDistanceKm } from "@/lib/distance-values";
import { gpsDistanceKm } from "./DeliveryEntry";

/** Tempo parado (min) estimado a partir dos horários de registro das paradas (GPS automático). */
export function idleMinutesFromStops(
  stops: { recorded_at?: string | null }[],
): number | null {
  const times = stops
    .map((s) => (s.recorded_at ? Date.parse(s.recorded_at) : NaN))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (times.length < 2) return null;
  let idle = 0;
  for (let i = 2; i < times.length; i++) {
    // Ignora o trecho inicial (coleta → partida) e gaps absurdos (>4h fora da corrida).
    const gapMin = (times[i]! - times[i - 1]!) / 60000;
    if (gapMin > 0 && gapMin <= 240) idle += gapMin;
  }
  return Math.round(idle);
}
import { DeliveryDistanceEditor } from "./DeliveryDistanceEditor";
import { DeliveryRouteDetails } from "./DeliveryRouteDetails";
import { resolveDeliveryLocation } from "@/lib/delivery-location";
import { deliveryFinishingDraft } from "@/lib/delivery-draft";
import { MapsNavigationLink } from "@/components/MapsNavigationLink";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MapPin, Navigation, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { deliveryMinutes } from "@/lib/operation-time";

import { EmptyState, SectionCard } from "@/components/ui-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useRemove, useUpdate, type Delivery } from "@/lib/data";

import { brl, dateTimeLabel, minutesLabel, num, paymentMethodLabel } from "@/lib/format";

import {
  geolocationErrorMessage,
  getCurrentPosition,
  isGeolocationError,
  navigationUrl,
  newStop,
  reverseGeocodeAddress,
  type Stop,
} from "@/lib/geo";
import { usePersistentState } from "@/lib/persistent-state";

import { useCalendarNow } from "@/hooks/useCalendarNow";

import { recordedStops, historyStops, routeTotals, type StoredStop } from "@/lib/delivery-records";

import { useDeliveryHistory } from "@/lib/data";
import { deliveryPeriod } from "@/lib/delivery-scope";
export const DeliveryHistory = memo(function DeliveryHistory() {
  const now = useCalendarNow();
  const [histRange, setHistRange] = useState<"hoje" | "7d" | "mes" | "tudo">("hoje");
  const range = useMemo(() => deliveryPeriod(histRange, now), [histRange, now]);
  const history = useDeliveryHistory(range);
  const data = useMemo(
    () => [
      ...new Map(
        (history.data?.pages.flatMap((page) => page.rows) ?? []).map((row) => [row.id, row]),
      ).values(),
    ],
    [history.data],
  );
  const [visible, setVisible] = useState(20);
  const fromTime = range.from?.getTime(),
    toTime = range.to?.getTime();
  useEffect(() => setVisible(20), [histRange, fromTime, toTime]);
  const [legacyDraft, setLegacyDraft] = usePersistentState<{
    id: string;
    stops: Stop[];
  } | null>("entregas.finishing", null, (value) => deliveryFinishingDraft.parse(value));
  const clearLegacyDraft = useCallback(() => setLegacyDraft(null), [setLegacyDraft]);
  const sentinel = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);
  const hasMore = data.length > visible || Boolean(history.hasNextPage);
  const loadMore = useCallback(async () => {
    if (loadingMore.current || history.isFetching || history.fetchStatus === "paused" || !hasMore)
      return;
    loadingMore.current = true;
    try {
      if (visible >= data.length) {
        const result = await history.fetchNextPage();
        if (result.isError) return;
      }
      setVisible((value) => value + 20);
    } finally {
      loadingMore.current = false;
    }
  }, [
    data.length,
    visible,
    hasMore,
    history.isFetching,
    history.fetchStatus,
    history.fetchNextPage,
  ]);

  useEffect(() => {
    const target = sentinel.current;
    if (
      !target ||
      !hasMore ||
      history.isError ||
      history.isFetching ||
      history.fetchStatus === "paused" ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadMore();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, history.isError, history.isFetching, history.fetchStatus, loadMore]);

  return (
    <SectionCard
      title="Histórico de entregas"
      description={`${history.data?.pages[0]?.total ?? data.length} corridas no período · ${Math.min(visible, data.length)} exibidas`}
    >
      <div className="mb-3 flex flex-wrap gap-1">
        {(
          [
            ["hoje", "Hoje"],
            ["7d", "Semanal"],
            ["mes", "Mês atual"],
            ["tudo", "Tudo"],
          ] as const
        ).map(([k, label]) => (
          <Button
            key={k}
            type="button"
            size="sm"
            className="min-h-11"
            variant={histRange === k ? "default" : "outline"}
            onClick={() => setHistRange(k)}
          >
            {label}
          </Button>
        ))}
      </div>
      {history.isPending ? (
        <p role="status">
          {history.fetchStatus === "paused"
            ? "Aguardando conexão para carregar este período."
            : "Carregando entregas…"}
        </p>
      ) : history.isError && !data.length ? null : data.length ? (
        <ul
          className="divide-y divide-border"
          aria-label="Entregas no período"
          aria-busy={history.isFetchingNextPage}
        >
          {data.slice(0, visible).map((delivery) => (
            <DeliveryHistoryItem
              key={delivery.id}
              delivery={delivery}
              legacyDraft={legacyDraft}
              clearLegacyDraft={clearLegacyDraft}
            />
          ))}
        </ul>
      ) : (
        <EmptyState>Nenhuma entrega registrada neste período.</EmptyState>
      )}
      {history.isError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Não foi possível carregar o histórico.{" "}
          <Button variant="outline" size="sm" onClick={() => void history.refetch()}>
            Tentar novamente
          </Button>
        </p>
      )}
      {hasMore && (
        <div ref={sentinel} className="mt-3 min-h-11">
          <Button
            className="w-full min-h-11"
            variant="outline"
            disabled={history.isFetching || history.fetchStatus === "paused"}
            onClick={() => void loadMore()}
          >
            {history.isFetchingNextPage ? "Carregando…" : "Carregar mais 20"}
          </Button>
        </div>
      )}
      <p
        role="status"
        aria-live="polite"
        className="mt-2 text-center text-xs text-muted-foreground"
      >
        {history.isFetchingNextPage
          ? "Carregando próximas entregas…"
          : data.length && !hasMore
            ? "Todas as entregas do período foram carregadas."
            : history.fetchStatus === "paused" && hasMore
              ? "Aguardando conexão para carregar mais entregas."
              : ""}
      </p>
    </SectionCard>
  );
});

const DeliveryHistoryItem = memo(function DeliveryHistoryItem({
  delivery: d,
  legacyDraft,
  clearLegacyDraft,
}: {
  delivery: Delivery;
  legacyDraft: { id: string; stops: Stop[] } | null;
  clearLegacyDraft: () => void;
}) {
  const updateDelivery = useUpdate<Record<string, unknown>>("deliveries", "deliveries");
  const remove = useRemove("deliveries", "deliveries");
  const [finishing, setFinishing, , draftRestored] = usePersistentState<{
    id: string;
    stops: Stop[];
  } | null>(`entregas.finishing:${d.id}`, null, (value) => deliveryFinishingDraft.parse(value));

  // Restore the earlier shared draft once, without discarding unsaved route points.
  useEffect(() => {
    if (!draftRestored || legacyDraft?.id !== d.id) return;
    setFinishing((current) => current ?? legacyDraft);
    clearLegacyDraft();
  }, [draftRestored, legacyDraft, d.id, setFinishing, clearLegacyDraft]);
  const [finishGeo, setFinishGeo] = useState<string | null>(null);
  const patchFinishStop = (stopId: string, values: Partial<Stop>) =>
    setFinishing((f) =>
      f ? { ...f, stops: f.stops.map((s) => (s.id === stopId ? { ...s, ...values } : s)) } : f,
    );

  /** Grava os pontos já informados na entrega em rota (sem concluir). */
  async function persistFinishStops(id: string, raw: StoredStop[], list2: Stop[]) {
    const filled = recordedStops(
      await Promise.all(
        list2
          .filter((s) => s.address.trim() || (s.lat != null && s.lng != null))
          .map((s) => resolveDeliveryLocation(s)),
      ),
    );
    if (!filled.length) return false;
    await updateDelivery.mutateAsync({
      id,
      values: { stops: [...raw, ...filled], status: "em_rota" },
    });
    return true;
  }

  async function captureFinishGps(stopId: string) {
    setFinishGeo(stopId);
    try {
      const { lat, lng } = await getCurrentPosition();
      patchFinishStop(stopId, { lat, lng, recorded_at: new Date().toISOString() });
      try {
        const place = await reverseGeocodeAddress(lat, lng);
        patchFinishStop(stopId, {
          address: place?.address || "",
        });
        toast.success(place?.address ? "Endereço preenchido pelo GPS" : "Localização capturada");
      } catch {
        patchFinishStop(stopId, { address: "" });
        toast.message("Localização capturada (endereço indisponível)");
      }
    } catch (err) {
      toast.error(
        isGeolocationError(err)
          ? geolocationErrorMessage(err)
          : "GPS indisponível neste dispositivo",
      );
    } finally {
      setFinishGeo(null);
    }
  }

  async function deliverWithGps(delivery: Delivery) {
    if (finishGeo !== null || updateDelivery.isPending) return;
    setFinishGeo(`quick-${delivery.id}`);
    try {
      const point = await getCurrentPosition({
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000,
      });
      const at = new Date().toISOString();
      const started = delivery.started_at ?? delivery.occurred_at;
      if (Date.parse(started) > Date.parse(at))
        throw new Error("Confira o horário do dispositivo antes de concluir");
      const final = await resolveDeliveryLocation({
        ...newStop("entrega"),
        address: "",
        lat: point.lat,
        lng: point.lng,
        recorded_at: at,
      });
      setFinishing({ id: delivery.id, stops: [final] });
      const allStops = recordedStops([...historyStops(delivery), final]);
      const totals = await routeTotals(allStops);
      await updateDelivery.mutateAsync({
        id: delivery.id,
        values: {
          status: "concluida",
          started_at: started,
          ended_at: at,
          duration_min: Math.max(0, Math.round((Date.parse(at) - Date.parse(started)) / 60000)),
          dropoff_address: final.address,
          stops: totals?.pts ?? allStops,
          distance_km: completionDistanceKm(delivery.distance_km, totals?.distanceKm),
          idle_min: idleMinutesFromStops(allStops) ?? Number(delivery.idle_min ?? 0),
        },
      });
      setFinishing(null);
      if (Number(delivery.distance_km) > 0)
        toast.success("Entrega concluída com o ponto GPS. Quilometragem informada preservada.");
      else if (totals)
        toast.success(
          `Entrega concluída · ${num(totals.distanceKm)} km estimados pelos pontos${totals.approximate ? " (aproximação)" : ""}`,
        );
      else
        toast.message(
          "Entrega concluída. Sem pontos suficientes para estimar a distância; revise os quilômetros da entrega.",
        );
    } catch (error) {
      toast.error(
        isGeolocationError(error)
          ? geolocationErrorMessage(error)
          : error instanceof Error
            ? error.message
            : "Não foi possível concluir a entrega",
      );
    } finally {
      setFinishGeo(null);
    }
  }
  /** Cancela a entrega em rota (recusada / sem corrida): sai de métricas, fica no histórico. */
  async function cancelDelivery(delivery: Delivery) {
    if (updateDelivery.isPending) return;
    const at = new Date().toISOString();
    const started = delivery.started_at ?? delivery.occurred_at;
    const previousStatus = delivery.status ?? "concluida";
    try {
      await updateDelivery.mutateAsync({
        id: delivery.id,
        values: {
          status: "cancelada",
          ended_at: at,
          duration_min: Math.max(0, Math.round((Date.parse(at) - Date.parse(started)) / 60000)),
        },
      });
      setFinishing(null);
      toast.message("Entrega cancelada. Ela continua no histórico, mas não conta para metas.", {
        action: {
          label: "Desfazer",
          onClick: () =>
            void updateDelivery
              .mutateAsync({ id: delivery.id, values: { status: previousStatus } })
              .then(() => toast.success("Cancelamento desfeito."))
              .catch(() => toast.error("Não foi possível reverter o cancelamento.")),
        },
      });
    } catch {
      toast.error("Não foi possível cancelar a entrega");
    }
  }
  /** Reativa uma entrega cancelada (volta a contar para métricas e metas). */
  async function restoreDelivery(delivery: Delivery) {
    if (updateDelivery.isPending) return;
    try {
      await updateDelivery.mutateAsync({
        id: delivery.id,
        values: { status: delivery.started_at ? "em_rota" : "concluida" },
      });
      toast.success("Entrega reativada. Ela volta a contar para metas e relatórios.");
    } catch {
      toast.error("Não foi possível reativar a entrega");
    }
  }

  const raw = historyStops(d);
  const status = d.status ?? "concluida";
  const nav = navigationUrl(
    raw.length
      ? raw
      : [
          {
            address: d.dropoff_address ?? "",
            lat: d.lat != null ? Number(d.lat) : null,
            lng: d.lng != null ? Number(d.lng) : null,
          },
        ],
  );
  return (
    <li
      key={d.id}
      data-delivery-id={d.id}
      className={
        status === "em_rota"
          ? "my-3 rounded-xl border border-primary/20 bg-primary/5 p-3"
          : status === "cancelada"
            ? "delivery-history-record py-4 opacity-70"
            : "delivery-history-record py-4"
      }
    >
      <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap sm:gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <p className="text-sm font-medium">
            {d.app_name} · {brl(Number(d.earnings) + Number(d.tip))}
            {status === "em_rota" ? (
              <span className="ml-2 rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-warning-foreground">
                Em rota
              </span>
            ) : null}
            {status === "cancelada" ? (
              <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                Cancelada
              </span>
            ) : null}
          </p>
          {status === "cancelada" ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Não conta para metas, receita ou relatórios.{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                disabled={updateDelivery.isPending}
                onClick={() => void restoreDelivery(d)}
              >
                Reativar entrega
              </button>
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {dateTimeLabel(d.occurred_at)} · {paymentMethodLabel(d.payment_method)} ·{" "}
            {num(Number(d.distance_km))} km · {minutesLabel(deliveryMinutes(d))} em entrega ·{" "}
            {minutesLabel(Number(d.idle_min))} parado
          </p>
          {status === "em_rota" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="min-h-11"
                disabled={
                  finishGeo !== null ||
                  updateDelivery.isPending ||
                  Boolean(finishing && finishing.id !== d.id)
                }
                onClick={() => void deliverWithGps(d)}
              >
                Entrega concluída (GPS)
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                aria-label="Cancelar entrega em rota"
                disabled={updateDelivery.isPending}
                onClick={() => void cancelDelivery(d)}
              >
                Cancelar
              </Button>
              <span className="text-xs text-muted-foreground">
                Preserva km informados; estima pelos pontos quando não há km.
              </span>
            </div>
          )}

          {d.started_at ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Início: {dateTimeLabel(d.started_at)} · Término:{" "}
              {d.ended_at ? dateTimeLabel(d.ended_at) : "Em andamento"}
            </p>
          ) : null}
        </div>
        {nav ? (
          <Button asChild variant="ghost" size="icon" aria-label="Abrir no Google Maps">
            <MapsNavigationLink href={nav}>
              <Navigation className="size-4" />
            </MapsNavigationLink>
          </Button>
        ) : null}
        <DeliveryDistanceEditor delivery={d} />
        <Button
          variant="ghost"
          size="icon"
          className="min-h-11 min-w-11"
          aria-label="Excluir"
          onClick={() => remove.mutate(d.id)}
        >
          <Trash2 className="size-4 text-destructive" />
        </Button>
      </div>

      {raw.length > 0 && <DeliveryRouteDetails stops={raw} />}

      {status === "em_rota" && (
        <div className="mt-3 flex flex-wrap gap-2" aria-label="Pontos da entrega em rota">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={updateDelivery.isPending || Boolean(finishing && finishing.id !== d.id)}
            onClick={() =>
              setFinishing((current) => {
                if (current?.id !== d.id)
                  return { id: d.id, stops: [newStop("entrega"), newStop("entrega")] };
                const stops = [...current.stops];
                stops.splice(Math.max(0, stops.length - 1), 0, newStop("entrega"));
                return { ...current, stops };
              })
            }
          >
            <Plus className="mr-1 size-4" />
            Adicionar ponto adicional
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={updateDelivery.isPending || Boolean(finishing && finishing.id !== d.id)}
            onClick={() =>
              setFinishing((current) =>
                current?.id === d.id ? current : { id: d.id, stops: [newStop("entrega")] },
              )
            }
          >
            <MapPin className="mr-1 size-4" />
            Editar paradas
          </Button>
        </div>
      )}
      {status === "em_rota" ? (
        finishing?.id === d.id ? (
          <div className="mt-2 space-y-2 rounded-md border border-border p-2">
            <p className="text-xs font-medium text-muted-foreground">Pontos restantes da rota</p>
            {finishing.stops.map((s, i) => (
              <div key={s.id} className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {raw.length + i + 1}.{" "}
                    {i === finishing.stops.length - 1
                      ? "Ponto final da entrega"
                      : "Ponto adicional"}
                  </span>
                  <select
                    value={s.kind}
                    onChange={(e) =>
                      patchFinishStop(s.id, {
                        kind: e.target.value as Stop["kind"],
                      })
                    }
                    className="min-h-11 rounded border border-input bg-background px-2 text-xs"
                    aria-label={`Tipo do ponto ${i + 1}`}
                  >
                    <option value="coleta">Coleta</option>
                    <option value="entrega">Entrega</option>
                  </select>
                  {finishing.stops.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ml-auto size-11 shrink-0"
                      aria-label={`Remover ponto ${i + 1}`}
                      onClick={() =>
                        setFinishing((f) =>
                          f ? { ...f, stops: f.stops.filter((x) => x.id !== s.id) } : f,
                        )
                      }
                    >
                      <X className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
                <div className="flex min-w-0 gap-2">
                  <Input
                    aria-label={
                      i === finishing.stops.length - 1
                        ? "Endereço final da entrega em rota"
                        : `Endereço adicional ${i + 1}`
                    }
                    value={s.address}
                    onChange={(e) =>
                      patchFinishStop(s.id, {
                        address: e.target.value,
                        lat: null,
                        lng: null,
                        recorded_at: undefined,
                      })
                    }
                    placeholder={s.kind === "coleta" ? "Nova coleta" : "Endereço de entrega"}
                    className="min-w-0 flex-1"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label={`Usar GPS no ponto ${i + 1}`}
                    disabled={finishGeo !== null}
                    onClick={() => captureFinishGps(s.id)}
                  >
                    <MapPin className="size-4" />
                  </Button>
                </div>
                {finishGeo === s.id ? (
                  <p className="text-xs text-muted-foreground">Buscando localização…</p>
                ) : s.lat != null && s.lng != null ? (
                  <p className="text-xs text-muted-foreground">
                    {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                  </p>
                ) : null}
              </div>
            ))}

            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                disabled={
                  !(
                    finishing.stops.at(-1)?.kind === "entrega" &&
                    (finishing.stops.at(-1)?.address.trim() || finishing.stops.at(-1)?.lat != null)
                  ) || updateDelivery.isPending
                }
                onClick={async () => {
                  const filled = recordedStops(
                    finishing.stops
                      .filter((s) => s.address.trim() || (s.lat != null && s.lng != null))
                      .map((s) => ({
                        kind: s.kind,
                        address: s.address.trim(),
                        lat: s.lat,
                        lng: s.lng,
                        ...(s.recorded_at ? { recorded_at: s.recorded_at } : {}),
                      })),
                  );
                  const last = filled[filled.length - 1];
                  try {
                    const allPts = [...raw, ...filled];
                    let routed: typeof allPts = allPts;
                    const extra: {
                      distance_km?: number;
                      duration_min?: number;
                      idle_min?: number;
                    } = {};
                    const totals = await routeTotals(allPts);
                    if (totals) {
                      routed = totals.pts as typeof allPts;
                      extra.distance_km = completionDistanceKm(d.distance_km, totals.distanceKm);
                      extra.duration_min = d.started_at
                        ? Math.round((Date.now() - Date.parse(d.started_at)) / 60000)
                        : totals.durationMin;
                      extra.idle_min = idleMinutesFromStops(routed) ?? Number(d.idle_min ?? 0);
                    } else {
                      // Sem serviço de rotas: usa a distância GPS encadeada para não travar a conclusão.
                      const fallbackKm = gpsDistanceKm(allPts);
                      if (fallbackKm != null && !(Number(d.distance_km) > 0)) {
                        extra.distance_km = fallbackKm;
                      }
                      extra.idle_min = idleMinutesFromStops(routed) ?? Number(d.idle_min ?? 0);
                      toast.message(
                        fallbackKm != null
                          ? `Serviço de rotas indisponível — distância calculada pelo GPS (${num(fallbackKm)} km).`
                          : "Não foi possível calcular a rota — verifique se os pontos têm endereço ou GPS preenchido.",
                      );
                    }
                    await updateDelivery.mutateAsync({
                      id: d.id,
                      values: {
                        dropoff_address: last?.address ?? "",
                        status: "concluida",
                        started_at: d.started_at ?? d.occurred_at,
                        ended_at: new Date().toISOString(),
                        estimated_duration_min:
                          totals?.durationMin ?? d.estimated_duration_min ?? null,
                        stops: routed,
                        ...extra,
                      },
                    });

                    setFinishing(null);
                    if (totals?.approximate && !(Number(d.distance_km) > 0)) {
                      toast.message(
                        `Rota concluída — distância aproximada (linha reta), o serviço de rota por ruas estava indisponível. ${num(totals.distanceKm)} km`,
                      );
                    } else {
                      toast.success("Rota concluída");
                    }
                  } catch {
                    toast.error("Erro ao salvar a rota");
                  }
                }}
              >
                Entrega concluída
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={
                  !finishing.stops.some((s) => s.address.trim()) || updateDelivery.isPending
                }
                onClick={async () => {
                  try {
                    const saved = await persistFinishStops(d.id, raw, finishing.stops);
                    if (saved) {
                      setFinishing({ id: d.id, stops: [newStop("entrega")] });
                      toast.success("Pontos salvos — entrega segue em rota");
                    }
                  } catch {
                    toast.error("Erro ao salvar os pontos");
                  }
                }}
              >
                Salvar pontos
              </Button>

              <Button type="button" size="sm" variant="outline" onClick={() => setFinishing(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null
      ) : null}
    </li>
  );
});

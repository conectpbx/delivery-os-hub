import { operationRecords } from "./operation-records";
import { sharedOperationClock, emptyOperationClock } from "./operation-clock";
// @refresh reset
// Remount consumers when this hook changes: an older mounted version may have
// a different hook signature after an editor update.
import { useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useDeliveries, useJourneys, useActiveWorkJourney } from "./data";
import { operationTime } from "./operation-time";

export type OperationDeliverySource = Pick<
  ReturnType<typeof useDeliveries>,
  "data" | "isPending" | "isError" | "refetch"
>;
const noSubscribe = () => () => {};
/** A supplied query must cover all deliveries overlapping the requested period. */
export function useOperationTime(
  from: Date,
  to: Date,
  source?: {
    deliveries: OperationDeliverySource;
  },
) {
  const { user } = useAuth();
  const includeRemote = to.getTime() >= Date.now();
  const ownDeliveries = useDeliveries({ from, to, overlap: true }, includeRemote, !source);
  const deliveries = source?.deliveries ?? ownDeliveries;
  const journeys = useJourneys({ from, to, overlap: true }, includeRemote);
  const clock = useMemo(
    () => (typeof window !== "undefined" && user?.id ? sharedOperationClock(user.id) : null),
    [user?.id],
  );
  const { now, active } = useSyncExternalStore(
    clock?.subscribe ?? noSubscribe,
    clock?.getSnapshot ?? emptyOperationClock,
    emptyOperationClock,
  );
  const remote = useActiveWorkJourney(includeRemote);
  const records = useMemo(
    () =>
      operationRecords(
        journeys.data ?? [],
        active,
        remote.data ?? null,
        includeRemote && remote.isSuccess,
      ),
    [journeys.data, active, remote.data, remote.isSuccess, includeRemote],
  );
  const fromTime = from.getTime(),
    toTime = to.getTime();
  const computed = useMemo(
    () =>
      operationTime(
        deliveries.data ?? [],
        records,
        new Date(fromTime),
        new Date(toTime),
        now ?? new Date(fromTime),
      ),
    [deliveries.data, records, fromTime, toTime, now],
  );
  return {
    ...computed,
    records,
    journeys,
    now: now ?? from,
    isPending:
      deliveries.isPending || journeys.isPending || (includeRemote && remote.isPending && !active),
    isError: deliveries.isError || journeys.isError || (includeRemote && remote.isError && !active),
    retry: () => {
      void deliveries.refetch();
      void journeys.refetch();
      if (includeRemote) void remote.refetch();
    },
  };
}

import { supabase } from "@/integrations/supabase/client";
import { createSharedJourneyReader } from "./shared-journey-read";
import type { TripState } from "./trip-tracker";

export const activeJourneyReader = createSharedJourneyReader(async (userId: string) => {
  const { data, error } = await supabase
    .from("active_work_journeys")
    .select("state")
    .eq("user_id", userId)
    .abortSignal(AbortSignal.timeout(10_000))
    .maybeSingle();
  if (error) throw error;
  return data?.state ? { ...(data.state as unknown as TripState), last: null } : null;
});

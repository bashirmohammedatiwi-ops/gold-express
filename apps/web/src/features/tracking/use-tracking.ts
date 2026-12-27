import type { Tracking } from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { savedKeys } from "./report-keys";

export interface TrackProps {
  token: string;
  shipment: Tracking;
}

const REFRESH_MS = 60_000;

export const useTracking = (token: string) =>
  useQuery({
    queryKey: ["track", token],
    queryFn: () => api<Tracking>(`/track/${token}?keys=${savedKeys(token).join(",")}`),
    refetchInterval: REFRESH_MS,
  });

/** يرسل ما طلبه الزبون، ثم يقرأ شحنته من جديد. onDone بعد وصول حالها الجديد */
export function useTrackAction<Body, Answer>(
  token: string,
  send: (body: Body) => Promise<Answer>,
  onDone?: (answer: Answer, shipment: Tracking | undefined) => void,
) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: async (answer) => {
      await queries.invalidateQueries({ queryKey: ["track", token] });
      onDone?.(answer, queries.getQueryData<Tracking>(["track", token]));
    },
  });
}

/** الخطوة في العنوان، فزر الرجوع في الهاتف يرجع إلى شحنته ولا يغلق الصفحة */
export function useStep() {
  const router = useRouter();
  const path = usePathname();
  const step = useSearchParams();
  return {
    isReporting: step.has("report"),
    isMovingDay: step.has("days"),
    isReceipt: step.has("receipt"),
    ticketId: Number(step.get("ticket")) || null,
    open: (query: string) => router.push(`${path}?${query}`),
    replace: (query: string) => router.replace(`${path}?${query}`),
    home: () => router.replace(path),
  };
}

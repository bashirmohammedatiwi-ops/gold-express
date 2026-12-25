import type { ScanKind } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { api, queryString } from "@/lib/api";
import { useSave } from "@/lib/queries";

export interface StartScan {
  kind: ScanKind;
  branchId: number;
  courierId?: string;
  tripId?: number;
  bagId?: number;
  merchantId?: number;
}

/** يفتح عمل المسح، أو يكمل المفتوح منه. back الشاشة التي يرجع إليها عند الإنهاء */
export function useStartScan(back: string) {
  const router = useRouter();
  const start = useSave((body: StartScan) =>
    api<{ id: number }>("/scan-sessions", { method: "POST", body }),
  );
  return {
    error: start.error,
    isPending: start.isPending,
    start: (body: StartScan, returnTo = back) =>
      start.mutate(body, {
        onSuccess: ({ id }) => router.push(`/scan/${id}${queryString({ back: returnTo })}`),
      }),
  };
}

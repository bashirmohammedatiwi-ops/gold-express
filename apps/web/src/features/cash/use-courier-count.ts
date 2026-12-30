import type { CashClosing, CountInput, CourierCountInput } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { forgetSaved } from "@/lib/unsaved";

export function reviewed({ id, counts, answer }: CashClosing) {
  return { id, counts: counts.length, answer };
}

// قد يتغير وضع الصندوق والتوريد ودفعات التجار أو تُفتح قضية بالفرق.
const affected = new Set([
  "cash-desk",
  "cash-closing",
  "branch-day",
  "remit-plan",
  "payouts",
  "case-counts",
  "cases",
  "cash-line",
  "overview",
  "box-checks",
]);
export function useCourierCount(path: string, review: CourierCountInput["review"]) {
  const client = useQueryClient();
  const me = useMe();
  const refresh = () =>
    client.invalidateQueries({
      predicate: (q) => !q.isActive() || affected.has(String(q.queryKey[0])),
    });
  return useMutation({
    retry: false,
    mutationFn: (input: CountInput) =>
      api<CashClosing>(path, { method: "POST", expectedUserId: me.id, body: { ...input, review } }),
    onSuccess: () => {
      forgetSaved();
      return refresh();
    },
    onError: async (error) => {
      if (error instanceof RequestError && error.code === "work_changed") {
        await client.invalidateQueries({ queryKey: ["me"] });
        return;
      }
      if (!(error instanceof RequestError) || error.status !== 422) await refresh();
    },
  });
}

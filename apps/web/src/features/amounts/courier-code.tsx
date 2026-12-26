"use client";

import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** وافق التاجر والمندوب بلا إنترنت: يقرأ له الموظف رمزاً يفحصه هاتفه */
export function CourierCode({ number }: { number: string }) {
  const issue = useSave(() =>
    api<{ code: string }>(`/shipments/${number}/amounts/approval-code`, { method: "POST" }),
  );
  if (!issue.data) {
    return (
      <div className="grid gap-2">
        <Button
          variant="secondary"
          className="justify-self-start"
          busy={issue.isPending}
          onClick={() => issue.mutate(undefined)}
        >
          المندوب بلا إنترنت؟ أعطه رمز الموافقة
        </Button>
        <FormError error={issue.error} />
      </div>
    );
  }
  return (
    <div role="status">
      <p>اقرأه للمندوب بالهاتف. يقبله هاتفه إذا كتب المبلغ نفسه وعدد القطع التي ترجع:</p>
      <p className="figure text-4xl tracking-[0.3em]">
        <bdi>{issue.data.code}</bdi>
      </p>
      <p className="text-sm text-muted">لهذه الشحنة وهذا المبلغ وهذا المندوب وحده.</p>
    </div>
  );
}

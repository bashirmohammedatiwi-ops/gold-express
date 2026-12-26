"use client";

import type { PricePreview } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";

/** أثر السعر على شحنات آخر 30 يوماً، قبل الحفظ */
export function PriceImpact({ target, ready }: { target: object; ready: boolean }) {
  const body = JSON.stringify(target);
  const { mutate, data, error } = useMutation({
    mutationFn: (json: string) =>
      api<PricePreview>("/prices/preview", {
        method: "POST",
        body: JSON.parse(json),
      }),
  });
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => mutate(body), 400);
    return () => clearTimeout(timer);
  }, [body, ready, mutate]);
  if (!ready || !data || error) return null;
  const change = data.after - data.before;
  return (
    <Notice tone="neutral">
      {data.shipments === 0
        ? "لا توجد شحنات بهذه المواصفات في آخر 30 يوماً، فلا أثر يُقاس."
        : `لو كان هذا السعر سارياً في آخر 30 يوماً، على ${counted(data.shipments, "shipment", "object")}: ${
            change === 0
              ? "لا يتغير مجموع الأجور."
              : `${change > 0 ? "يزيد" : "ينقص"} مجموع الأجور ${formatMoney(Math.abs(change))}.`
          }`}
    </Notice>
  );
}

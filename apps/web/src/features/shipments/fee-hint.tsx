"use client";

import { FEE_SOURCE_LABELS, type Quote } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";

/** التاجر، ومتجره إذا كان له متاجر */
export interface Sender {
  merchantId: number;
  storeId: number | null;
}

/** الأجرة كما يحسبها السيرفر، ومصدرها لمن يحق له رؤية الأسعار */
export function FeeHint({ sender, areaId }: { sender: Sender | undefined; areaId: number }) {
  const query = useQuery({
    queryKey: ["quote", sender, areaId],
    queryFn: () => api<Quote>("/quotes", { method: "POST", body: { ...sender, areaId } }),
    enabled: sender !== undefined,
    retry: false,
  });
  if (query.error) return <span className="text-bad">{query.error.message}</span>;
  if (!query.data) return "تظهر الأجرة هنا";
  const { fee, pricing } = query.data;
  return `أجرة التوصيل ${formatMoney(fee)}${pricing ? `، ${FEE_SOURCE_LABELS[pricing.source]}` : ""}`;
}

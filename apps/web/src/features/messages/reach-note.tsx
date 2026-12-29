"use client";

import { type AudienceBody, smsParts } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BigAmount, ListState } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { costText } from "./phone-state";
import { reachQuery } from "./queries";

/** كم سيصلهم، قبل أن يُكتب شيء. يتغير مع كل اختيار */
export function ReachNote({
  audience,
  sms,
  price,
}: {
  audience: AudienceBody;
  /** نص رسالة الهاتف كاملاً */
  sms: string;
  price: number | null;
}) {
  const query = useQuery(reachQuery(audience));
  if (!query.data) return <ListState query={query} empty={false} emptyText="" />;
  const { merchants, people, phones } = query.data;
  const parts = smsParts(sms);
  const cost = costText(phones * parts, price);
  return (
    <div role="status" className="grid gap-1.5">
      <BigAmount label="عدد التجار">{formatNumber(merchants)}</BigAmount>
      <p className="text-muted">
        يراه في التطبيق أو البوابة أصحاب الحسابات ومدراء متاجرهم: {formatNumber(people)}.
      </p>
      {audience.byPhone && (
        <p className="text-muted">
          هواتف تصلها رسالة: {formatNumber(phones)}. أجزاء كل رسالة: {formatNumber(parts)}.
          {cost && ` كلفتها ${cost}.`}
        </p>
      )}
    </div>
  );
}

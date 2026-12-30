"use client";

import { type AgreementCounts, can, PRICE_NOTICE_DAYS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, LoadMore, Panel, Strip, Toggle } from "@/components/ui";
import { AgreementTable } from "@/features/agreements/agreement-table";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { agreementCountsQuery, agreementsQuery, useMe } from "@/lib/queries";

const SHOW: { key: string; label: string; count?: keyof AgreementCounts }[] = [
  { key: "", label: "الكل" },
  { key: "pending", label: "تنتظر الموافقة", count: "pending" },
  { key: "ending", label: `تنتهي خلال ${PRICE_NOTICE_DAYS} يوماً`, count: "ending" },
  { key: "below_floor", label: "تحت الحد", count: "belowFloor" },
];

export default function AgreementsPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("show");
  const counts = useQuery(agreementCountsQuery).data;
  const query = useInfiniteQuery({
    ...agreementsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const agreements = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="الأسعار المتفق عليها"
      download={{ name: "agreements", filters }}
      actions={
        can(me, "agreements.propose") && (
          <ButtonLink variant="gold" href="/agreements/new">
            <Plus aria-hidden className="size-4" />
            سعر جديد
          </ButtonLink>
        )
      }
    >
      <Strip>
        {SHOW.map(({ key, label, count }) => (
          <Toggle
            key={key}
            pressed={filters.show === key}
            onChange={() => setFilters({ show: key })}
          >
            {label}
            {count && counts && <b className="ms-2 tabular-nums">{formatNumber(counts[count])}</b>}
          </Toggle>
        ))}
      </Strip>
      <Panel>
        {agreements.length > 0 && <AgreementTable agreements={agreements} />}
        <ListState
          query={query}
          empty={agreements.length === 0}
          emptyText={filters.show ? "لا شيء هنا الآن." : "لا يوجد سعر متفق عليه بعد."}
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

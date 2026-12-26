"use client";

import { type AgreementCounts, can, PRICE_NOTICE_DAYS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { ButtonLink, ListState, LoadMore, Panel, Toggle } from "@/components/ui";
import { AgreementTable } from "@/features/agreements/agreement-table";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { MERCHANT_TABS } from "@/lib/nav-tabs";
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
      description="سعر خاص لتاجر أو لمتجر واحد من متاجره، بمدة وموافقة"
      download={{ name: "agreements", filters }}
      header={<SectionTabs label="شاشات التجار" tabs={MERCHANT_TABS} />}
      actions={
        can(me, "agreements.propose") && (
          <ButtonLink variant="primary" href="/agreements/new">
            <Plus aria-hidden className="size-4" />
            سعر جديد
          </ButtonLink>
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        {SHOW.map(({ key, label, count }) => (
          <Toggle
            key={key}
            pressed={filters.show === key}
            onChange={() => setFilters({ show: key })}
          >
            {label} {count && counts && formatNumber(counts[count])}
          </Toggle>
        ))}
      </div>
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

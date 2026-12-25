"use client";

import { can, STATUS_LABELS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  Toggle,
} from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { ShipmentTable } from "@/features/shipments/shipment-table";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { shipmentsQuery, useMe } from "@/lib/queries";

/** فلاتر تأتي من روابط الشاشات الأخرى، ولا قائمة لها هنا، فتظهر كزر يلغيها */
const FROM_LINKS = {
  q: "بحث",
  merchantId: "شحنات تاجر واحد",
  courierId: "بعهدة مندوب واحد",
  stationId: "في محطة واحدة",
  regionId: "في إقليم واحد",
  branchId: "من فرع واحد أو إليه",
} as const;
type LinkFilter = keyof typeof FROM_LINKS;

export default function ShipmentsPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters(
    "q",
    "status",
    "direction",
    "atBranchId",
    "late",
    "needsArea",
    "offHours",
    "merchantId",
    "courierId",
    "stationId",
    "regionId",
    "branchId",
  );
  const query = useInfiniteQuery({
    ...shipmentsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const shipments = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const select = (numbers: string[], on: boolean) => {
    const next = new Set(selected);
    for (const number of numbers) {
      if (on) next.add(number);
      else next.delete(number);
    }
    setSelected(next);
  };

  return (
    <Page
      title="الشحنات"
      description="الأحدث أولاً"
      download={{ name: "shipments", filters, hasPhones: true }}
      actions={
        can(me, "shipments.write") && (
          <ButtonLink variant="primary" href="/shipments/new">
            <Plus aria-hidden className="size-4" />
            شحنة جديدة
          </ButtonLink>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <FilterSelect
          label="الحالة"
          value={filters.status}
          onChange={(event) => setFilters({ status: event.target.value })}
        >
          <option value="">كل الحالات</option>
          <LabelOptions labels={STATUS_LABELS} />
        </FilterSelect>
        <BranchFilter
          label="موجودة في فرع"
          every="في كل الفروع"
          value={filters.atBranchId}
          onChange={(atBranchId) => setFilters({ atBranchId })}
        />
        <Toggle
          pressed={filters.late === "true"}
          onChange={(on) => setFilters({ late: on ? "true" : "" })}
        >
          متأخرة
        </Toggle>
        <Toggle
          pressed={filters.needsArea === "true"}
          onChange={(on) => setFilters({ needsArea: on ? "true" : "" })}
        >
          بلا منطقة
        </Toggle>
        <Toggle
          pressed={filters.offHours === "true"}
          onChange={(on) => setFilters({ offHours: on ? "true" : "" })}
        >
          خارج الدوام
        </Toggle>
        <Toggle
          pressed={filters.direction === "return"}
          onChange={(on) => setFilters({ direction: on ? "return" : "" })}
        >
          راجعة
        </Toggle>
        {(Object.keys(FROM_LINKS) as LinkFilter[])
          .filter((key) => filters[key])
          .map((key) => (
            <Button key={key} variant="quiet" onClick={() => setFilters({ [key]: "" })}>
              {FROM_LINKS[key]}
              {key === "q" && `: ${filters.q}`}
              <X aria-label="إلغاء" className="size-4" />
            </Button>
          ))}
      </div>
      <Panel>
        {selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-brand-tint px-4 py-2.5">
            <p className="font-semibold">المحددة: {formatNumber(selected.size)}</p>
            <div className="flex gap-2">
              <Button variant="quiet" onClick={() => setSelected(new Set())}>
                إلغاء التحديد
              </Button>
              {selected.size <= 100 ? (
                <LabelsLink numbers={[...selected]}>طباعة الملصقات</LabelsLink>
              ) : (
                <p className="self-center text-bad">100 ملصق كحد أقصى في المرة</p>
              )}
            </div>
          </div>
        )}
        {shipments.length > 0 && (
          <ShipmentTable shipments={shipments} selected={selected} onSelect={select} />
        )}
        <ListState
          query={query}
          empty={shipments.length === 0}
          emptyText="لا توجد شحنة بهذا البحث."
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

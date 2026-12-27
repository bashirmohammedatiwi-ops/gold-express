"use client";

import { can, STATUS_LABELS, type Status } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus, Printer, X } from "lucide-react";
import { useState } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  CheckLine,
  ListState,
  LoadMore,
  Panel,
  SelectField,
  Strip,
  Toggle,
} from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { ShipmentTable } from "@/features/shipments/shipment-table";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { branchesQuery, shipmentsQuery, useMe } from "@/lib/queries";

/** فلاتر تأتي من روابط الشاشات الأخرى، ولا قائمة لها هنا، فتظهر كزر يلغيها */
const FROM_LINKS = {
  q: "بحث",
  merchantId: "شحنات تاجر واحد",
  courierId: "بعهدة مندوب واحد",
  stationId: "في محطة واحدة",
  regionId: "في إقليم واحد",
  branchId: "من فرع واحد أو إليه",
} as const;
/** تصفية بضغطة واحدة: الفلتر وقيمته واسمه */
const QUICK = [
  ["late", "true", "متأخرة"],
  ["needsArea", "true", "بلا منطقة"],
  ["direction", "return", "راجعة"],
  ["offHours", "true", "خارج الدوام"],
] as const;
const MOST_LABELS = 100;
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
  const branches = useQuery(branchesQuery).data ?? [];
  const query = useInfiniteQuery({
    ...shipmentsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const shipments = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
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
          <ButtonLink variant="gold" href="/shipments/new">
            <Plus aria-hidden className="size-4" />
            شحنة جديدة
          </ButtonLink>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Strip>
          <Toggle
            pressed={!QUICK.some(([key]) => filters[key])}
            onChange={() => setFilters(Object.fromEntries(QUICK.map(([key]) => [key, ""])))}
          >
            الكل
          </Toggle>
          {QUICK.map(([key, value, label]) => (
            <Toggle
              key={key}
              pressed={filters[key] === value}
              onChange={(on) => setFilters({ [key]: on ? value : "" })}
            >
              {label}
            </Toggle>
          ))}
        </Strip>
        <Button
          variant="secondary"
          aria-pressed={selected !== null}
          onClick={() => setSelected(selected ? null : new Set())}
        >
          <Printer aria-hidden className="size-4.5" />
          {selected ? "ألغِ التحديد" : "حدد للطباعة"}
        </Button>
        <FiltersButton
          title="أي شحنات؟"
          empty="الحالة والفرع"
          chosen={[
            filters.status && STATUS_LABELS[filters.status as Status],
            branches.find(({ id }) => String(id) === filters.atBranchId)?.name,
          ]}
        >
          <SelectField
            label="الحالة"
            value={filters.status}
            onChange={(event) => setFilters({ status: event.target.value })}
          >
            <option value="">كل الحالات</option>
            <LabelOptions labels={STATUS_LABELS} />
          </SelectField>
          {branches.length > 1 && (
            <SelectField
              label="موجودة في فرع"
              value={filters.atBranchId}
              onChange={(event) => setFilters({ atBranchId: event.target.value })}
            >
              <option value="">في كل الفروع</option>
              <NamedOptions items={branches} />
            </SelectField>
          )}
        </FiltersButton>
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
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-panel bg-brand-tint px-4 py-2.5">
            <CheckLine
              checked={shipments.length > 0 && shipments.every((s) => selected.has(s.number))}
              onChange={(on) =>
                select(
                  shipments.map((s) => s.number),
                  on,
                )
              }
            >
              كل المعروض. المحددة: {formatNumber(selected.size)}
            </CheckLine>
            {selected.size > MOST_LABELS && (
              <p className="text-bad">{MOST_LABELS} ملصق كحد أقصى في المرة</p>
            )}
            {selected.size > 0 && selected.size <= MOST_LABELS && (
              <LabelsLink numbers={[...selected]}>طباعة الملصقات</LabelsLink>
            )}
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

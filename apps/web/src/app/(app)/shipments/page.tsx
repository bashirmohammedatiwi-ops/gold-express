"use client";

import { can, type FilterValues } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { ListChecks, Plus } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { Button, ButtonLink, CheckLine, ListState, LoadMore, Panel } from "@/components/ui";
import { ColumnsButton } from "@/features/shipments/columns-dialog";
import { LabelsLink } from "@/features/shipments/labels-link";
import { useShipmentFilters } from "@/features/shipments/list-filters";
import { ListSentence } from "@/features/shipments/list-sentence";
import { ListTotals } from "@/features/shipments/list-totals";
import { SaveSearch, SearchTabs } from "@/features/shipments/saved-searches";
import { ShipmentTable } from "@/features/shipments/shipment-table";
import { formatNumber } from "@/lib/format";
import { shipmentsQuery, useMe } from "@/lib/queries";

const MOST_LABELS = 100;

export default function ShipmentsPage() {
  const me = useMe();
  const { filters, columns, change, replace, setColumns } = useShipmentFilters();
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
  const search = { filters: filters as FilterValues, columns };

  return (
    <Page
      title="الشحنات"
      description="الأحدث أولاً"
      download={{
        name: "shipments",
        filters: { ...filters, columns: columns.join(",") },
        hasPhones: true,
      }}
      actions={
        can(me, "shipments.write") && (
          <ButtonLink variant="gold" href="/shipments/new">
            <Plus aria-hidden className="size-4" />
            شحنة جديدة
          </ButtonLink>
        )
      }
    >
      <SearchTabs {...search} onOpen={replace} />
      <ListSentence filters={filters} first={shipments[0]} onChange={change}>
        <SaveSearch {...search} />
      </ListSentence>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex-1 basis-56">
          <ListTotals filters={filters} />
        </div>
        <ColumnsButton columns={columns} onChange={setColumns} />
        <Button
          variant="secondary"
          aria-pressed={selected !== null}
          onClick={() => setSelected(selected ? null : new Set())}
        >
          <ListChecks aria-hidden className="size-4.5" />
          {selected ? "ألغِ التحديد" : "حدد"}
        </Button>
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
          <ShipmentTable
            shipments={shipments}
            columns={columns}
            selected={selected}
            onSelect={select}
          />
        )}
        <ListState
          query={query}
          empty={shipments.length === 0}
          emptyText="لا توجد شحنة بهذه الشروط. ألغِ واحداً منها."
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

"use client";

import { BULK_ACTIONS, can, type FilterValues, MOST_BULK, onlyReads } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { ListChecks, Plus } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { Button, ButtonLink, CheckLine, ListState, LoadMore, Panel } from "@/components/ui";
import { BulkBar } from "@/features/bulk/bulk-bar";
import { ColumnsButton } from "@/features/shipments/columns-dialog";
import { useShipmentFilters } from "@/features/shipments/list-filters";
import { AddCondition, ListSentence } from "@/features/shipments/list-sentence";
import { ListTotals } from "@/features/shipments/list-totals";
import { SaveSearch, SearchTabs } from "@/features/shipments/saved-searches";
import { ShipmentTable } from "@/features/shipments/shipment-table";
import { formatNumber } from "@/lib/format";
import { shipmentsQuery, useMe } from "@/lib/queries";

export default function ShipmentsPage() {
  const me = useMe();
  const { filters, columns, change, replace, setColumns } = useShipmentFilters();
  const query = useInfiniteQuery({
    ...shipmentsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const shipments = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  // لا تحسم القائمة صلاحية الإسناد، فالمعاينة وحدها تعرف الفرع والحمولة والتأجيل.
  const warehouse =
    selected && can(me, BULK_ACTIONS.assign.permission)
      ? shipments.filter((s) => s.status === "at_warehouse" && s.direction === "forward")
      : [];
  const select = (numbers: string[], on: boolean) => {
    const next = new Set(selected);
    for (const number of numbers) {
      if (on) next.add(number);
      else next.delete(number);
    }
    setSelected(next);
  };
  /** قد لا تكون وصلت كلها بعد، فنطلب ما ينقص حتى الحد */
  const selectMost = async () => {
    let listed = shipments;
    let hasMore = query.hasNextPage;
    while (hasMore && listed.length < MOST_BULK) {
      const next = await query.fetchNextPage();
      if (next.isError) return;
      listed = next.data?.pages.flatMap((page) => page.items) ?? listed;
      hasMore = next.hasNextPage;
    }
    setSelected(new Set(listed.slice(0, MOST_BULK).map(({ number }) => number)));
  };
  const search = { filters: filters as FilterValues, columns };

  return (
    <Page
      title="جميع الطلبات"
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
        {/* ثلاثتها في سطر واحد على الهاتف */}
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:gap-2 max-sm:*:grow max-sm:*:px-3">
          <AddCondition filters={filters} onChange={change} />
          <ColumnsButton columns={columns} onChange={setColumns} />
          {!onlyReads(me) && (
            <Button
              variant="secondary"
              aria-pressed={selected !== null}
              onClick={() => setSelected(selected ? null : new Set())}
            >
              <ListChecks aria-hidden className="size-4.5" />
              {selected ? "ألغِ التحديد" : "حدد"}
            </Button>
          )}
        </div>
      </div>
      <Panel>
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-panel bg-brand-tint px-4 py-1.5">
            <CheckLine
              checked={shipments.length > 0 && shipments.every((s) => selected.has(s.number))}
              onChange={(on) =>
                select(
                  shipments.map((s) => s.number),
                  on,
                )
              }
            >
              كل المعروض: {formatNumber(shipments.length)}
            </CheckLine>
            {warehouse.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2">
                <Button
                  variant="secondary"
                  disabled={query.isPlaceholderData || query.isFetchingNextPage}
                  onClick={() =>
                    setSelected(new Set(warehouse.slice(0, MOST_BULK).map((s) => s.number)))
                  }
                >
                  {selected.size ? "استبدل التحديد بشحنات المخزن" : "حدد شحنات المخزن"} (
                  {formatNumber(Math.min(warehouse.length, MOST_BULK))})
                </Button>
                <span className="text-xs text-muted">
                  {warehouse.length > MOST_BULK
                    ? `أول ${formatNumber(MOST_BULK)} من المعروض`
                    : "من المعروض فقط"}
                  ، دون الراجع. نتحقق من الإسناد في المعاينة.
                </span>
              </div>
            )}
            {(query.hasNextPage || shipments.length > MOST_BULK) && (
              <Button variant="quiet" busy={query.isFetchingNextPage} onClick={selectMost}>
                حدد أول {MOST_BULK} من النتائج
              </Button>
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
      <BulkBar
        numbers={[...(selected ?? [])]}
        onChanged={(numbers) => select(numbers, false)}
        onClear={() => setSelected(null)}
      />
    </Page>
  );
}

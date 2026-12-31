"use client";

import {
  BULK_ACTIONS,
  can,
  type FilterValues,
  type ListedShipment,
  MOST_BULK,
  onlyReads,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ListChecks, Plus } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Page } from "@/components/page";
import { Button, ButtonLink, CheckLine, ListState, LoadMore, Panel } from "@/components/ui";
import { BulkBar } from "@/features/bulk/bulk-bar";
import { OutsideSelection, PasteSelection } from "@/features/bulk/paste-selection";
import { usePasted } from "@/features/bulk/pasted-numbers";
import { ColumnsButton } from "@/features/shipments/columns-dialog";
import { useShipmentFilters } from "@/features/shipments/list-filters";
import { AddCondition, EmptySearch, ListSentence } from "@/features/shipments/list-sentence";
import { ListTotals } from "@/features/shipments/list-totals";
import { SaveSearch, SearchTabs } from "@/features/shipments/saved-searches";
import { ShipmentTable } from "@/features/shipments/shipment-table";
import { formatNumber } from "@/lib/format";
import { meQuery, shipmentsQuery, useMe } from "@/lib/queries";

function uniqueRows(pages: readonly { items: ListedShipment[] }[]) {
  const rows = new Map<string, ListedShipment>();
  for (const page of pages) for (const row of page.items) rows.set(row.number, row);
  return Array.from(rows.values());
}
export default function ShipmentsPage() {
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const scope = JSON.stringify([
    me.id,
    cover,
    me.scope,
    me.regionId,
    me.branchId,
    me.role,
    me.permissions,
  ]);
  const settings = useShipmentFilters();
  if (!can(me, "shipments.read"))
    return <Page title="جميع الطلبات">لا تملك صلاحية قراءة الشحنات</Page>;
  // الأعمدة لا تغيّر مجموعة الشحنات، أما البحث والحساب فيبدآن تحديداً جديداً.
  return <Results key={scope} settings={settings} scope={scope} />;
}

function Results({
  settings,
  scope,
}: {
  settings: ReturnType<typeof useShipmentFilters>;
  scope: string;
}) {
  const me = useMe();
  const { filters, columns, setColumns } = settings;
  const [changing, transition] = useTransition();
  const change: typeof settings.change = (values) => transition(() => settings.change(values));
  const replace: typeof settings.replace = (values) => transition(() => settings.replace(values));
  const base = shipmentsQuery(filters);
  const query = useInfiniteQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const ready =
    !changing &&
    query.isSuccess &&
    query.isFetchedAfterMount &&
    !query.isPlaceholderData &&
    !query.isPaused;
  const shipments = ready ? uniqueRows(query.data.pages) : [];
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const loaded = new Set(shipments.map((row) => row.number));
  const pasted = usePasted(
    filters,
    scope,
    query.dataUpdatedAt,
    ready && !query.isFetching,
    selected,
    loaded,
  );
  const active = useRef<symbol | null>(null);
  const [picking, setPicking] = useState(false);
  const [warning, setWarning] = useState("");
  const cancel = useCallback(() => {
    active.current = null;
    setPicking(false);
    setWarning("");
  }, []);
  // يبقى حوار الشروط مفتوحاً بينما تتبدل النتائج خلفه.
  const key = JSON.stringify(filters);
  const [selectionKey, setSelectionKey] = useState(key);
  if (key !== selectionKey) {
    setSelectionKey(key);
    pasted.reset();
    setSelected(null);
    setPicking(false);
    setWarning("");
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: إلغاء اختيار أول مئة عند تغيّر شروط البحث
  useLayoutEffect(
    () => () => {
      active.current = null;
    },
    [key],
  );
  const clear = () => {
    pasted.reset();
    cancel();
    setSelected(null);
  };
  const select = useCallback(
    (numbers: string[], on: boolean) => {
      cancel();
      setSelected((previous) => {
        if (!previous) return null;
        const next = new Set(previous);
        for (const number of numbers) {
          if (on) next.add(number);
          else next.delete(number);
        }
        return next.size > MOST_BULK ? previous : next;
      });
    },
    [cancel],
  );
  const chosen =
    selected && ready
      ? [
          ...shipments.filter((row) => selected.has(row.number)).map((row) => row.number),
          ...pasted.outside,
        ]
      : [];
  if (
    key === selectionKey &&
    ready &&
    !pasted.pending &&
    selected &&
    chosen.length !== selected.size
  ) {
    setSelected(new Set(chosen));
    setWarning("خرجت شحنات من النتائج. راجع التحديد قبل المتابعة.");
  }
  const warehouse =
    selected && can(me, BULK_ACTIONS.assign.permission)
      ? shipments.filter((s) => s.status === "at_warehouse" && s.direction === "forward")
      : [];
  const blocked = !ready || query.isFetching || picking || pasted.pending;
  const selectMost = async () => {
    if (blocked || active.current || !selected) return;
    const token = Symbol();
    active.current = token;
    setPicking(true);
    setWarning("");
    try {
      let listed = shipments;
      let cursor = query.data.pages.at(-1)?.nextCursor;
      const seen = new Set<number>();
      while (cursor != null && listed.length < MOST_BULK) {
        if (seen.has(cursor)) break;
        seen.add(cursor);
        const next = await query.fetchNextPage({ cancelRefetch: false });
        if (active.current !== token || next.isError || !next.data) return;
        const rows = uniqueRows(next.data.pages);
        if (rows.length <= listed.length) break;
        listed = rows;
        cursor = next.data.pages.at(-1)?.nextCursor;
      }
      if (cursor != null && listed.length < MOST_BULK) {
        setWarning("توقّف تحميل الشحنات. لم يتغيّر تحديدك.");
        return;
      }
      pasted.reset();
      setSelected(new Set(listed.slice(0, MOST_BULK).map((row) => row.number)));
    } finally {
      if (active.current === token) {
        active.current = null;
        setPicking(false);
      }
    }
  };
  const search = { scope, filters: filters as FilterValues, columns };

  return (
    <Page
      title="جميع الطلبات"
      {...(ready &&
        shipments.length > 0 && {
          download: {
            name: "shipments",
            filters: { ...filters, columns: columns.join(",") },
            hasPhones: true,
            more: { filter: "moves", label: "ومعها ورقة بكل ما حدث لكل شحنة" },
          },
        })}
      actions={
        can(me, "shipments.write") && (
          <ButtonLink prefetch={false} variant="gold" href="/shipments/new">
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
          <ListTotals filters={filters} scope={scope} visible={ready} loaded={shipments.length} />
        </div>
        {/* ثلاثتها في سطر واحد على الهاتف */}
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:gap-2 max-sm:*:grow max-sm:*:px-3">
          <AddCondition filters={filters} onChange={change} />
          <ColumnsButton columns={columns} onChange={setColumns} />
          {!onlyReads(me) && (selected || shipments.length > 0) && (
            <Button
              variant="secondary"
              aria-pressed={selected !== null}
              disabled={!selected && blocked}
              onClick={() => (selected ? clear() : setSelected(new Set()))}
            >
              <ListChecks aria-hidden className="size-4.5" />
              {selected
                ? "ألغِ التحديد"
                : Object.values(BULK_ACTIONS).some(({ permission }) => can(me, permission))
                  ? "حدد"
                  : "حدد للطباعة"}
            </Button>
          )}
        </div>
      </div>
      <Panel>
        {warning && (
          <p role="alert" className="p-3">
            {warning}
          </p>
        )}
        {selected && ready && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-panel bg-brand-tint px-4 py-1.5">
            <CheckLine
              disabled={blocked || shipments.length + pasted.outside.length > MOST_BULK}
              checked={shipments.length > 0 && shipments.every((s) => selected.has(s.number))}
              onChange={(on) =>
                select(
                  shipments.map((s) => s.number),
                  on,
                )
              }
            >
              كل المعروض ({formatNumber(shipments.length)})
            </CheckLine>
            <PasteSelection
              key={key}
              filters={filters}
              selected={selected}
              loaded={loaded}
              disabled={blocked}
              revision={query.dataUpdatedAt}
              onAdd={(numbers) => {
                if (blocked || selected.size + numbers.length > MOST_BULK) return;
                pasted.apply([...pasted.outside, ...numbers.filter((n) => !loaded.has(n))]);
                select(numbers, true);
              }}
            />
            {warehouse.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2">
                <Button
                  variant="secondary"
                  disabled={blocked}
                  onClick={() => {
                    pasted.reset();
                    setSelected(new Set(warehouse.slice(0, MOST_BULK).map((s) => s.number)));
                  }}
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
              <Button variant="quiet" disabled={blocked} busy={picking} onClick={selectMost}>
                حدد أول {MOST_BULK} من النتائج
              </Button>
            )}
            <span className="text-sm text-muted">
              {formatNumber(chosen.length)} من {formatNumber(MOST_BULK)} · تغيير الشروط يلغي التحديد
            </span>
          </div>
        )}
        {selected &&
          ready &&
          (pasted.failed ? (
            <div role="alert" className="p-3">
              تعذّر فحص المحدد خارج المعروض.{" "}
              <Button variant="secondary" onClick={() => void pasted.retry()}>
                أعد التحقق
              </Button>
            </div>
          ) : pasted.pending ? (
            <p role="status" className="p-3">
              نتحقق من المحدد خارج المعروض…
            </p>
          ) : (
            pasted.outside.length > 0 && (
              <OutsideSelection
                numbers={pasted.outside}
                disabled={blocked}
                remove={(n) => select([n], false)}
              />
            )
          ))}
        {shipments.length > 0 && (
          <ShipmentTable
            shipments={shipments}
            columns={columns}
            disabled={blocked}
            selected={selected}
            onSelect={select}
          />
        )}
        {query.isPaused ? (
          <p className="p-4" role="alert">
            بانتظار الاتصال لتحديث الشحنات.
          </p>
        ) : ready && shipments.length === 0 && !query.hasNextPage ? (
          <EmptySearch filters={filters} onChange={change} replace={replace} />
        ) : (
          <ListState
            query={{
              isPending: !ready && !query.isError,
              error: query.error,
              refetch: query.refetch,
            }}
            empty={shipments.length === 0}
            emptyText="لا توجد شحنات في هذه الصفحة."
          />
        )}
        {ready && !picking && <LoadMore query={query} />}
      </Panel>
      <BulkBar
        key={key}
        numbers={chosen}
        disabled={blocked}
        onChanged={(numbers) => select(numbers, false)}
        onClear={clear}
      />
    </Page>
  );
}

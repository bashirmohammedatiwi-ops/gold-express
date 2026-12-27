"use client";

import { can, GOVERNORATES } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileUp, Plus } from "lucide-react";
import { useState } from "react";
import { SetupFileDialog } from "@/components/setup-file-dialog";
import { Button, FilterSelect, ListState, Notice, Panel, PanelTitle, Table } from "@/components/ui";
import { DestinationGrid, EditableCell, zoneLabel } from "@/features/prices/destination-grid";
import { PriceDialog } from "@/features/prices/price-dialog";
import { PriceFileDate } from "@/features/prices/price-file-date";
import { PriceListDialog } from "@/features/prices/price-list-dialog";
import { PriceRequestsPanel } from "@/features/prices/price-requests-panel";
import { currentFee, type PriceCell, PriceValue, pricesOf } from "@/features/prices/price-value";
import { useFilters } from "@/lib/filters";
import { numberOrNull, startOfDay } from "@/lib/form";
import { formatDate, formatNumber } from "@/lib/format";
import { branchesQuery, priceListsQuery, pricesQuery, useMe } from "@/lib/queries";

export default function PricesPage() {
  const canWrite = can(useMe(), "prices.write");
  const [{ priceListId: chosen }, setFilters] = useFilters("priceListId");
  const priceListId = numberOrNull(chosen);
  const query = useQuery(pricesQuery(priceListId));
  const lists = useQuery(priceListsQuery).data ?? [];
  const branches = useQuery(branchesQuery).data ?? [];
  const [editing, setEditing] = useState<PriceCell>();
  const [adding, setAdding] = useState<"list" | "file">();
  const [day, setDay] = useState("");

  const prices = query.data ?? [];
  const title = lists.find((list) => list.id === priceListId)?.name ?? "السعر العام";
  const fromOneBranch = prices.filter((price) => price.originBranchId !== null);
  const onEdit = (cell: PriceCell) => (canWrite ? () => setEditing(cell) : undefined);

  return (
    <>
      <PriceRequestsPanel />
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              <div className="flex flex-wrap gap-2.5">
                <FilterSelect
                  label="قائمة الأسعار"
                  value={chosen}
                  onChange={(event) => setFilters({ priceListId: event.target.value })}
                  className="sm:w-56!"
                >
                  <option value="">السعر العام</option>
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name} (التجار: {formatNumber(list.merchantCount)})
                    </option>
                  ))}
                </FilterSelect>
                {canWrite && (
                  <>
                    <Button variant="secondary" onClick={() => setAdding("file")}>
                      <FileUp aria-hidden className="size-4" />
                      من Excel
                    </Button>
                    <Button variant="secondary" onClick={() => setAdding("list")}>
                      <Plus aria-hidden className="size-4" />
                      قائمة جديدة
                    </Button>
                  </>
                )}
              </div>
            }
          >
            {title} (د.ع)
          </PanelTitle>
          {query.data ? (
            <DestinationGrid
              cell={(to, label) => {
                const cell = { ...to, originBranchId: null };
                return (
                  <EditableCell label={`سعر ${label}`} onEdit={onEdit(cell)}>
                    <PriceValue
                      prices={pricesOf(prices, cell)}
                      missing={priceListId === null ? "بلا سعر" : "من السعر العام"}
                    />
                  </EditableCell>
                );
              }}
            />
          ) : (
            <ListState query={query} empty={false} emptyText="" />
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-4.5">
          <Notice tone="brand">
            <b className="block text-lg">أي سعر يُطبق؟</b>
            النظام يأخذ أول سعر يجده للمنطقة: المتفق عليه مع المتجر، ثم مع التاجر، ثم قائمة التاجر،
            ثم السعر العام. والسعر المحدد لفرع الإرسال يسبق سعر كل الفروع. الشحنة تبقى على سعر يوم
            إنشائها.
          </Notice>
          {fromOneBranch.length > 0 && (
            <Panel>
              <PanelTitle>أسعار خاصة بفرع الإرسال (د.ع)</PanelTitle>
              <Table head={["من فرع", "إلى", "الموقع", "السعر", "يسري من"]}>
                {fromOneBranch.map((price) => (
                  <tr key={price.id}>
                    <td className="font-semibold">
                      {branches.find((b) => b.id === price.originBranchId)?.name}
                    </td>
                    <td>{GOVERNORATES[price.governorate]}</td>
                    <td>{zoneLabel(price.isCenter)}</td>
                    <td className="py-1.5!">
                      <EditableCell
                        label={`سعر ${GOVERNORATES[price.governorate]} من فرع محدد`}
                        onEdit={onEdit(price)}
                      >
                        <PriceValue prices={[price]} missing="ينتهي" />
                      </EditableCell>
                    </td>
                    <td>{formatDate(price.effectiveFrom)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
          )}
        </div>
      </div>
      {editing && (
        <PriceDialog
          title={title}
          priceListId={priceListId}
          cell={editing}
          current={currentFee(pricesOf(prices, editing))}
          onClose={() => setEditing(undefined)}
        />
      )}
      {adding === "file" && (
        <SetupFileDialog
          kind="prices"
          title={`${title} من Excel`}
          query={{ priceListId, effectiveFrom: startOfDay(day) }}
          onClose={() => setAdding(undefined)}
        >
          <PriceFileDate value={day} onChange={setDay} />
        </SetupFileDialog>
      )}
      {adding === "list" && (
        <PriceListDialog
          onClose={() => setAdding(undefined)}
          onCreated={(id) => {
            setAdding(undefined);
            setFilters({ priceListId: String(id) });
          }}
        />
      )}
    </>
  );
}

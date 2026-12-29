"use client";

import { type BranchRoute, CARRIED_BY, can, daysSaid } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { Badge, Button, FilterSelect, ListState, Pages, Panel, Table } from "@/components/ui";
import { RouteDialog } from "@/features/branch-routes/route-dialog";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { branchRoutesQuery } from "@/lib/work-queries";

const PAGE_SIZE = 50;

export default function BranchRoutesPage() {
  const me = useMe();
  const canWrite = me.scope === "company" && can(me, "branches.write");
  const [filters, setFilters] = useFilters("branchId", "carriedBy", "page");
  const query = useQuery({ ...branchRoutesQuery(filters), placeholderData: keepPreviousData });
  const [open, setOpen] = useState<BranchRoute | "new">();
  const routes = query.data?.items ?? [];
  const isFiltered = filters.branchId !== "" || filters.carriedBy !== "";
  return (
    <Page
      title="مسارات الفروع"
      description="من يحمل الشحنات بين كل فرعين، وكم يكلّف ذلك الشركة، ومتى يخرج"
      download={{
        name: "branch-routes",
        filters: { branchId: filters.branchId, carriedBy: filters.carriedBy },
      }}
      actions={
        canWrite && (
          <Button variant="gold" onClick={() => setOpen("new")}>
            <Plus aria-hidden className="size-4" />
            مسار جديد
          </Button>
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <BranchFilter
          value={filters.branchId}
          onChange={(branchId) => setFilters({ branchId, page: "" })}
        />
        <FilterSelect
          label="من يحملها"
          value={filters.carriedBy}
          onChange={(event) => setFilters({ carriedBy: event.target.value, page: "" })}
        >
          <option value="">كل من يحمل</option>
          <LabelOptions labels={CARRIED_BY} />
        </FilterSelect>
      </div>
      <Panel>
        {routes.length > 0 && (
          <>
            <Table
              head={[
                "من",
                "إلى",
                "من يحملها",
                ...(routes.some(({ costCenter }) => costCenter !== null)
                  ? ["المركز (د.ع)", "الأطراف (د.ع)", "ثابت الرحلة (د.ع)"]
                  : []),
                "تخرج",
                "الطريق",
                "",
              ]}
            >
              {routes.map((route) => (
                <RouteRow
                  key={route.id}
                  route={route}
                  {...(canWrite ? { onEdit: () => setOpen(route) } : {})}
                />
              ))}
            </Table>
            <Pages
              page={Number(filters.page) || 1}
              size={PAGE_SIZE}
              total={query.data?.total ?? 0}
              onChange={(page) => setFilters({ page: String(page) })}
            />
          </>
        )}
        <ListState
          query={query}
          empty={routes.length === 0}
          emptyText={
            isFiltered
              ? "لا مسار بهذا الاختيار."
              : "لا مسارات بعد. الرحلات تُفتح بدونها، لكن بلا كلفة في التقارير."
          }
        />
      </Panel>
      {open && (
        <RouteDialog
          {...(open === "new" ? { branchId: filters.branchId } : { route: open })}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Page>
  );
}

function RouteRow({ route, onEdit }: { route: BranchRoute; onEdit?: () => void }) {
  const way = `من ${route.fromBranchName} إلى ${route.toBranchName}`;
  return (
    <tr>
      <td className="font-semibold whitespace-nowrap">{route.fromBranchName}</td>
      <td className="font-semibold whitespace-nowrap">
        {route.toBranchName}
        {!route.isActive && (
          <span className="ms-2">
            <Badge tone="bad">متوقف</Badge>
          </span>
        )}
      </td>
      <td>
        {route.haulerName ?? CARRIED_BY[route.carriedBy]}
        {route.haulerName && (
          <span className="block text-xs text-muted">{CARRIED_BY[route.carriedBy]}</span>
        )}
        {route.driverName && (
          <span className="block text-xs text-muted">مع {route.driverName}</span>
        )}
      </td>
      {route.costCenter !== null &&
        ([route.costCenter, route.costOutskirts ?? 0, route.costTrip ?? 0] as const).map(
          (cost, column) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: ثلاثة أعمدة ثابتة بترتيبها
            <td key={column} className="tabular-nums">
              {formatNumber(cost)}
            </td>
          ),
        )}
      <td className="min-w-32">
        {daysSaid(route.days)}
        {route.leavesAt && (
          <span className="block text-xs text-muted">
            الساعة <bdi dir="ltr">{route.leavesAt}</bdi>
          </span>
        )}
      </td>
      <td className="whitespace-nowrap tabular-nums">
        {route.hours === null ? (
          <span className="text-muted">غير مكتوب</span>
        ) : (
          `${formatNumber(route.hours)} ساعة`
        )}
      </td>
      <td className="text-end">
        {onEdit && (
          <Button variant="quiet" aria-label={`تعديل مسار ${way}`} onClick={onEdit}>
            <Pencil aria-hidden className="size-4" />
          </Button>
        )}
      </td>
    </tr>
  );
}

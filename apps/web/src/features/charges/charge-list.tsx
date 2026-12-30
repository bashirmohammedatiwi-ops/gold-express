"use client";

import { CHARGE_VIEW_CODES, CHARGE_VIEWS, type Charge, type ChargeView } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Dot, ListState, LoadMore, OpenLink, Panel, Strip, Table, Toggle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { chargesQuery } from "@/lib/work-queries";
import { dotOf, stateOf } from "./charge-state";

const EMPTY: Record<ChargeView, string> = {
  deciding: "لا خصم ينتظر قراراً.",
  consent: "لا قرار ينتظر موافقة موظف.",
  paying: "لا موظف يسدد أقساطاً.",
  done: "لم ينتهِ أي خصم بعد.",
};

/** كل موظف عليه خصم أو دين، من إبلاغه حتى آخر قسط */
export function ChargeList() {
  // فرع واحد لا يحتاج عموداً يعيد اسمه في كل سطر
  const isMany = useMe().scope !== "branch";
  const [filters, setFilters] = useFilters("view", "branchId");
  const view = CHARGE_VIEW_CODES.find((code) => code === filters.view) ?? "deciding";
  const shown = { view, branchId: filters.branchId };
  const query = useInfiniteQuery({ ...chargesQuery(shown), placeholderData: keepPreviousData });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page title="خصم على موظف" download={{ name: "charges", filters: shown }}>
      <div className="flex flex-wrap gap-2.5">
        <Strip>
          {CHARGE_VIEW_CODES.map((code) => (
            <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
              {CHARGE_VIEWS[code]}
            </Toggle>
          ))}
        </Strip>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel>
        {items.length > 0 && (
          <Table head={["الموظف", ...(isMany ? ["الفرع"] : []), "المرحلة", "المبلغ (د.ع)", ""]}>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="font-semibold whitespace-nowrap">{item.userName}</td>
                {isMany && <td>{item.branchName ?? "الإدارة العامة"}</td>}
                <td>
                  <span className="flex items-center gap-2.5">
                    <Dot tone={dotOf(item)} />
                    {stateOf(item)}
                  </span>
                </td>
                <td className="font-bold tabular-nums">{formatNumber(shownAmount(item))}</td>
                <td className="text-end">
                  <OpenLink
                    href={`/charges/${item.id}`}
                    label={`${item.userName}، ${stateOf(item)}`}
                  />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={items.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

const shownAmount = ({ stage, remaining, amount, value }: Charge): number =>
  stage === "instalments" ? remaining : stage === "refund" ? -remaining : (amount ?? value);

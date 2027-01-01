"use client";

import { can, type Merchant } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
} from "@/components/ui";
import { MerchantDialog } from "@/features/merchants/merchant-dialog";
import { useFilters, useListSearch } from "@/lib/filters";
import { merchantsQuery, useMe } from "@/lib/queries";

const STATUS = {
  "": "الكل",
  active: "الفعالون",
  trusted: "الموثوقون",
  inactive: "المتوقفون",
  no_follow_up: "المعفون من المتابعة",
};

/** من يعمل كغيره لا حال له تُكتب. السبب تحت الحال، فلا يُفتح الملف ليُعرف لماذا */
const hasState = ({ isActive, trustReason, noFollowUpReason }: Merchant): boolean =>
  !isActive || trustReason !== null || noFollowUpReason !== null;
function MerchantState({ merchant }: { merchant: Merchant }) {
  const { isActive, stopReason, trustReason, noFollowUpReason } = merchant;
  return (
    <>
      {trustReason !== null && <Badge tone="brand">موثوق</Badge>}
      {!isActive && <Badge tone="bad">متوقف</Badge>}
      {[stopReason ?? trustReason, noFollowUpReason && `بلا متابعة: ${noFollowUpReason}`].map(
        (reason) =>
          reason && (
            <span key={reason} className="mt-1 block text-xs text-muted">
              {reason}
            </span>
          ),
      )}
    </>
  );
}

export default function MerchantsPage() {
  const me = useMe();
  const [{ q, ...filters }, setFilters] = useFilters("branchId", "status", "pending", "q");
  const search = useListSearch(q, (text) => setFilters({ q: text }));
  const isNarrowed = search.settled !== "" || Object.values(filters).some(Boolean);
  const query = useInfiniteQuery({
    ...merchantsQuery({ ...filters, q: search.settled }),
    placeholderData: keepPreviousData,
  });
  const merchants = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [adding, setAdding] = useState(false);
  // موظف الفرع تجاره كلهم من فرعه
  const hasBranches = me.scope !== "branch";
  const hasStates = merchants.some(hasState);
  return (
    <Page
      title="التجار"
      download={{ name: "merchants", filters: { ...filters, q: search.settled } }}
      actions={
        can(me, "merchants.write") && (
          <Button variant="gold" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            تاجر جديد
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="اسم التاجر أو هاتفه" value={search.text} onChange={search.setText} />
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
        <Strip>
          {Object.entries(STATUS).map(([key, label]) => (
            <Toggle
              key={key}
              pressed={filters.status === key}
              onChange={() => setFilters({ status: key })}
            >
              {label}
            </Toggle>
          ))}
          {can(me, "prices.read") && (
            <Toggle
              pressed={filters.pending === "price_list"}
              onChange={(pressed) => setFilters({ pending: pressed ? "price_list" : "" })}
            >
              قائمة تنتظر الموافقة
            </Toggle>
          )}
        </Strip>
      </div>
      <Panel>
        {merchants.length > 0 && (
          <Table
            head={[
              "التاجر",
              ...(hasBranches ? ["الفرع المسؤول"] : []),
              ...["نوع البضاعة", "الأسعار"],
              ...(hasStates ? ["الحالة"] : []),
              "",
            ]}
          >
            {merchants.map((merchant) => (
              <tr key={merchant.id}>
                <td>
                  <span className="block font-semibold">{merchant.name}</span>
                  <span dir="ltr" className="text-xs text-muted tabular-nums">
                    {merchant.phone}
                  </span>
                  {merchant.merged.length > 0 && (
                    <span className="block text-xs text-muted">
                      ضُم إليه{" "}
                      <bdi dir="ltr">{merchant.merged.map(({ phone }) => phone).join("، ")}</bdi>
                    </span>
                  )}
                </td>
                {hasBranches && <td>{merchant.branchName}</td>}
                <td>{merchant.goodsType}</td>
                {/* السعر العام هو المعتاد، فيُكتب على الهاتف ما خالفه وحده */}
                <td className={merchant.priceListName ? undefined : "text-muted max-md:hidden"}>
                  {merchant.priceListName ?? "السعر العام"}
                </td>
                {hasStates && (
                  <td className="empty:hidden md:empty:table-cell">
                    {hasState(merchant) && <MerchantState merchant={merchant} />}
                  </td>
                )}
                <td className="text-end">
                  <OpenLink href={`/merchants/${merchant.id}`} label={`فتح ${merchant.name}`} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={merchants.length === 0}
          emptyText={
            isNarrowed
              ? "لا يوجد تاجر بهذا البحث."
              : can(me, "merchants.write")
                ? "لا تاجر هنا بعد. أضف أول تاجر من «تاجر جديد»."
                : "لا تاجر هنا بعد."
          }
        />
        <LoadMore query={query} />
      </Panel>
      {adding && <MerchantDialog merchant={null} onClose={() => setAdding(false)} />}
    </Page>
  );
}

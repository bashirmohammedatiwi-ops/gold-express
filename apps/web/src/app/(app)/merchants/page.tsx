"use client";

import { can, type Merchant } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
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
  Table,
  Toggle,
} from "@/components/ui";
import { MerchantDialog } from "@/features/merchants/merchant-dialog";
import { useFilters, useSearchText } from "@/lib/filters";
import { merchantsQuery, useMe } from "@/lib/queries";

const STATUS = {
  "": "الكل",
  active: "الفعالون",
  trusted: "الموثوقون",
  inactive: "المتوقفون",
  no_follow_up: "المعفون من المتابعة",
};

/** السبب تحت الحال، فلا يُفتح الملف ليُعرف لماذا */
function MerchantState({ merchant }: { merchant: Merchant }) {
  const { isActive, stopReason, trustReason, noFollowUpReason } = merchant;
  return (
    <>
      {isActive && trustReason === null && <Badge tone="good">فعال</Badge>}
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
  const search = useSearchText(useSearchParams().get("q") ?? "");
  const [filters, setFilters] = useFilters("branchId", "status", "pending");
  const query = useInfiniteQuery({
    ...merchantsQuery({ ...filters, q: search.settled }),
    placeholderData: keepPreviousData,
  });
  const merchants = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [adding, setAdding] = useState(false);
  return (
    <Page
      title="التجار"
      description="كل تاجر يتبع الفرع الذي سجله، يستلم منه ويدفع له"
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
      <div className="flex flex-wrap gap-2.5">
        <SearchInput label="اسم التاجر أو هاتفه" value={search.text} onChange={search.setText} />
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
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel>
        {merchants.length > 0 && (
          <Table
            head={["التاجر", "الفرع المسؤول", "نوع البضاعة", "الأسعار", "فتح الطرد", "الحالة", ""]}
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
                <td>{merchant.branchName}</td>
                <td>{merchant.goodsType ?? <span className="text-muted">غير مكتوب</span>}</td>
                <td>{merchant.priceListName ?? "السعر العام"}</td>
                <td>{merchant.allowOpen ? "يُسمح" : "لا يُسمح"}</td>
                <td>
                  <MerchantState merchant={merchant} />
                </td>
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
          emptyText="لا يوجد تاجر بهذا البحث."
        />
        <LoadMore query={query} />
      </Panel>
      {adding && <MerchantDialog merchant={null} onClose={() => setAdding(false)} />}
    </Page>
  );
}

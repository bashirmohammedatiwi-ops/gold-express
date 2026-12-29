"use client";

import { OWN_MERCHANT_VIEWS, type OwnMerchantView } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button, ListState, LoadMore, Panel, SearchInput, Strip, Toggle } from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { AddMerchant } from "./add-merchant";
import { CommissionPanel } from "./commission-panel";
import { MerchantTable } from "./merchant-table";
import { ownMerchantsQuery, partnerQuery } from "./queries";

const isView = (text: string): text is OwnMerchantView => text in OWN_MERCHANT_VIEWS;
const EMPTY: Record<OwnMerchantView, string> = {
  active: "لا تاجر معك بعد. أضف أول تاجر، أو دع نظامك يضيفه.",
  waiting: "لا أحد ينتظر منه جواب.",
  past: "لم يرفض أحد ولم يخرج.",
};

/** من يعمل الشريك باسمهم: يجد التاجر باسمه أو برقم طلب له، ومنه طلباته وماله */
export function PartnerPage() {
  const [filters, setFilters] = useFilters("view", "q");
  const { text, setText, settled } = useSearchText(filters.q);
  const view = isView(filters.view) ? filters.view : "active";
  const isSearching = settled !== "";
  const [isAdding, setAdding] = useState(false);
  const mayAdd = useCan("account.own");
  const overview = useQuery(partnerQuery).data;
  const listed = { view, q: settled };
  const query = useInfiniteQuery({
    ...ownMerchantsQuery(listed),
    placeholderData: keepPreviousData,
  });
  const merchants = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <PortalPage
      title="التجار"
      description="من ترسل طلباتهم باسمهم"
      download={{ name: "partner-shops", filters: listed }}
      actions={
        mayAdd && (
          <Button variant="gold" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-5" />
            أضف تاجراً
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="اسم التاجر أو هاتفه أو رقم طلب له" value={text} onChange={setText} />
        <Strip>
          {(Object.keys(OWN_MERCHANT_VIEWS) as OwnMerchantView[]).map((one) => (
            <Toggle
              key={one}
              pressed={view === one && !isSearching}
              onChange={() => {
                setText("");
                setFilters({ view: one, q: "" });
              }}
            >
              {OWN_MERCHANT_VIEWS[one]}{" "}
              {overview && overview[one] > 0 && (
                <b className="tabular-nums">{formatNumber(overview[one])}</b>
              )}
            </Toggle>
          ))}
        </Strip>
      </div>
      <Panel>
        {merchants.length > 0 && (
          <MerchantTable
            merchants={merchants}
            isActive={isSearching || view === "active"}
            q={/^\d+$/.test(settled) ? settled : ""}
          />
        )}
        <ListState
          query={query}
          empty={merchants.length === 0}
          emptyText={isSearching ? "لا تاجر لك بهذا الاسم أو الرقم." : EMPTY[view]}
        />
        <LoadMore query={query} />
      </Panel>
      {overview?.commission && <CommissionPanel commission={overview.commission} />}
      {isAdding && <AddMerchant onClose={() => setAdding(false)} />}
    </PortalPage>
  );
}

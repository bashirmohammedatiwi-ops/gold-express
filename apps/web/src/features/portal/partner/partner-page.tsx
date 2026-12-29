"use client";

import {
  OWN_MERCHANT_VIEWS,
  type OwnMerchant,
  type OwnMerchantView,
  PARTNER_LINK_LABELS,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  Button,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { AddMerchant } from "./add-merchant";
import { CommissionPanel } from "./commission-panel";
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

function MerchantTable({
  merchants,
  isActive,
  q,
}: {
  merchants: OwnMerchant[];
  /** من لا يعمل معه الآن لا يعرف الشريك طلباته ولا ماله */
  isActive: boolean;
  /** وجده برقم طلب، فيفتحه على هذا الطلب */
  q: string;
}) {
  const seesOrders = useCan("shipments.read");
  const seesMoney = useCan("money.use");
  const head = [
    "التاجر",
    ...(isActive && seesOrders ? ["طلبات لم تصل بعد"] : []),
    ...(isActive && seesMoney ? ["لم يُدفع له بعد"] : []),
    ...(isActive ? [] : ["الحال"]),
  ];
  return (
    <Table head={head}>
      {merchants.map(({ id, merchantId, name, reference, status, askedAt, ...one }) => (
        <tr key={id}>
          <td className="max-md:basis-full">
            {merchantId === null ? (
              <b className="font-semibold">{name}</b>
            ) : (
              <Link href={`/partner/${merchantId}${queryString({ q })}`} className={textLink}>
                {name}
              </Link>
            )}
            {status !== "active" && isActive && (
              <>
                {" "}
                <Badge>{PARTNER_LINK_LABELS[status]}</Badge>
              </>
            )}
            <span className="block text-xs text-muted">
              رقمه عندك <bdi>{reference}</bdi>
              {one.isPaidToPartner && " · يخرج ماله في كشوفك"}
            </span>
          </td>
          {isActive && seesOrders && (
            <td className="tabular-nums">
              {one.running === null ? "" : formatNumber(one.running)}
            </td>
          )}
          {isActive && seesMoney && (
            <td className="font-semibold whitespace-nowrap tabular-nums">
              {one.due !== null && merchantId !== null && (
                <Link href={`/partner/${merchantId}/money`} className={textLink}>
                  <bdi>{formatMoney(one.due)}</bdi>
                </Link>
              )}
            </td>
          )}
          {!isActive && (
            <td>
              {PARTNER_LINK_LABELS[status]}، سُئل {formatDate(askedAt)}
            </td>
          )}
        </tr>
      ))}
    </Table>
  );
}

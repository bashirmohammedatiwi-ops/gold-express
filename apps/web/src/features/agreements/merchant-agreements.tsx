"use client";

import { can, type Merchant } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { ButtonLink, ListState, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { agreementsQuery, useMe } from "@/lib/queries";
import { AgreementTable } from "./agreement-table";

/** كل اتفاقات التاجر، ما سرى منها وما انتهى. لا يُحذف منها شيء */
export function MerchantAgreements({ merchant }: { merchant: Merchant }) {
  const query = useInfiniteQuery(agreementsQuery({ merchantId: String(merchant.id) }));
  const agreements = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Panel>
      <PanelTitle
        aside={
          can(useMe(), "agreements.propose") &&
          merchant.isActive && (
            <ButtonLink href={`/agreements/new?merchantId=${merchant.id}`}>
              <Plus aria-hidden className="size-4" />
              سعر متفق عليه
            </ButtonLink>
          )
        }
      >
        الأسعار المتفق عليها معه
      </PanelTitle>
      {agreements.length > 0 && <AgreementTable agreements={agreements} />}
      <ListState
        query={query}
        empty={agreements.length === 0}
        emptyText="لا اتفاق معه، فشحناته على قائمته أو السعر العام. ومن فتح شريك حسابه فعلى سعر الشريك."
      />
      <LoadMore query={query} />
    </Panel>
  );
}

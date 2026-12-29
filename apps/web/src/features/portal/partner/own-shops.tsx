"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, PanelTitle, textLink } from "@/components/ui";
import { MerchantTable } from "./merchant-table";
import { ownMerchantsQuery } from "./queries";

/** ما يكفي نظرة. والبقية في شاشتهم */
const FIRST = 8;

/** تجار الشريك في رئيسيته: عمله عندهم، لا في طلبات باسمه هو */
export function OwnShops() {
  const query = useInfiniteQuery(ownMerchantsQuery({ view: "active", q: "" }));
  const merchants = query.data?.pages[0]?.items ?? [];
  return (
    <Panel>
      <PanelTitle
        aside={
          <Link href="/partner" className={textLink}>
            كلهم
          </Link>
        }
      >
        تجارك
      </PanelTitle>
      {merchants.length > 0 && <MerchantTable merchants={merchants.slice(0, FIRST)} isActive />}
      <ListState
        query={query}
        empty={merchants.length === 0}
        emptyText="لا تاجر معك بعد. أضف أول تاجر من «التجار»."
      />
    </Panel>
  );
}

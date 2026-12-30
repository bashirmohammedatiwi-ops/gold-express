"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Panel, PanelTitle } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { casesQuery } from "@/lib/work-queries";
import { CaseRows } from "./case-list";

/** مشاكل شحنة واحدة. يُبلَّغ عن جديدة من «ماذا حدث؟» */
export function ShipmentCases({ number }: { number: string }) {
  const scope = useTicketScope();
  const me = useMe();
  const enabled = !!scope && can(me, "shipments.read");
  const query = useInfiniteQuery({ ...casesQuery({ number }, scope, me.id), enabled });
  const cases = enabled && query.isSuccess ? (query.data.pages[0]?.items ?? []) : [];
  if (cases.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>مشاكلها</PanelTitle>
      <CaseRows cases={cases} />
    </Panel>
  );
}

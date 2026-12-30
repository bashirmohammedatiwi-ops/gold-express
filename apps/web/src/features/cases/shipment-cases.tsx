"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Panel, PanelTitle } from "@/components/ui";
import { useTicketScope } from "@/lib/ticket-scope";
import { casesQuery } from "@/lib/work-queries";
import { CaseRows } from "./case-list";

/** مشاكل شحنة واحدة. يُبلَّغ عن جديدة من «ماذا حدث؟» */
export function ShipmentCases({ number }: { number: string }) {
  const scope = useTicketScope();
  const query = useInfiniteQuery({ ...casesQuery({ number }, scope), enabled: !!scope });
  const cases = scope && query.isSuccess ? (query.data.pages[0]?.items ?? []) : [];
  if (cases.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>مشاكلها</PanelTitle>
      <CaseRows cases={cases} />
    </Panel>
  );
}

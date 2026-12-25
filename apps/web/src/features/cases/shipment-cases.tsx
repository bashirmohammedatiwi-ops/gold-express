"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Panel, PanelTitle } from "@/components/ui";
import { OpenTicketButton } from "@/features/tickets/open-ticket-dialog";
import { useMe } from "@/lib/queries";
import { casesQuery } from "@/lib/work-queries";
import { CaseRows } from "./case-list";
import { ReportDialog } from "./report-dialog";

/** مشاكل شحنة واحدة، ومنها يُبلَّغ عن جديدة */
export function ShipmentCases({ number }: { number: string }) {
  const me = useMe();
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const cases = useInfiniteQuery(casesQuery({ number })).data?.pages[0]?.items ?? [];
  const reports = can(me, "cases.work");
  if (cases.length === 0 && !reports) return null;
  return (
    <Panel>
      <PanelTitle
        aside={
          reports && (
            <div className="flex flex-wrap gap-2.5">
              <OpenTicketButton number={number} />
              <Button variant="secondary" onClick={() => setReporting(true)}>
                بلّغ عن مشكلة
              </Button>
            </div>
          )
        }
      >
        مشاكلها
      </PanelTitle>
      <CaseRows cases={cases} />
      {cases.length === 0 && <p className="px-5 pb-5 text-muted">لا مشكلة مسجلة عليها.</p>}
      {reporting && (
        <ReportDialog
          number={number}
          onDone={(id) => router.push(`/cases/${id}`)}
          onClose={() => setReporting(false)}
        />
      )}
    </Panel>
  );
}

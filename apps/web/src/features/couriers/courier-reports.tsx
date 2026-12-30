"use client";
import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Button, Panel, PanelTitle } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { reportsQuery } from "@/lib/work-queries";
import { Report } from "./report-item";

export function WaitingReports({ branchId }: { branchId: number }) {
  return <Reports about={{ branchId }} closed={false} />;
}

export function CaseReports({ caseId, closed }: { caseId: number; closed: boolean }) {
  return <Reports about={{ caseId }} closed={closed} />;
}

function Reports({
  about,
  closed,
}: {
  about: { branchId: number } | { caseId: number };
  closed: boolean;
}) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && (can(me, "couriers.supervise") || can(me, "cases.decide"));
  const query = useQuery({ ...reportsQuery(about, scope, me.id), enabled });
  if (!enabled) return null;
  const errorNotice = query.isError ? (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      تعذّر تحديث بلاغات المندوبين
      <Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>
        أعد تحميل البلاغات
      </Button>
    </div>
  ) : null;
  // عند عطل عابر يبقى نص الرد في ذاكرة المكوّن، دون عرض بيانات الاتصال.
  const interrupted =
    query.error instanceof RequestError &&
    (query.error.status >= 500 || query.error.code === "offline");
  if ((!query.isSuccess && !interrupted) || !query.data?.length) return errorNotice;
  const waiting = "branchId" in about;
  return (
    <>
      {errorNotice}
      <div hidden={interrupted}>
        <Panel waiting={waiting} className={waiting ? "bg-gold-wash!" : ""}>
          <PanelTitle>{waiting ? "ينتظرون ردك الآن" : "بلاغ المندوب من هاتفه"}</PanelTitle>
          {waiting && query.data.length >= 100 && (
            <p className="px-5">تظهر أول ١٠٠ بلاغ فقط. قد توجد بلاغات أخرى بانتظار الرد.</p>
          )}
          <ul className="divide-y divide-line px-4 pb-2 sm:px-5">
            {query.data.map((report) => (
              <li
                key={JSON.stringify([scope, report.id, report.answeredAt, closed])}
                className="py-4"
              >
                <Report
                  interrupted={interrupted}
                  asOf={query.dataUpdatedAt}
                  report={report}
                  showsCase={waiting}
                  closed={closed}
                />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

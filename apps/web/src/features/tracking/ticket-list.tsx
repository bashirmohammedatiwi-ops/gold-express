import type { TrackReport } from "@dahab/shared";
import { ChevronLeft } from "lucide-react";
import { formatMoment } from "@/lib/format";
import { useStep } from "./use-tracking";

/** بلاغاته عن هذه الشحنة. ما كُتب من هاتف آخر يُعرف حاله ولا يُفتح */
export function TicketList({ reports }: { reports: readonly TrackReport[] }) {
  const { open } = useStep();
  if (reports.length === 0) return null;
  return (
    <section className="card px-4.5">
      <h2 className="pt-3.5 text-lg">بلاغاتك</h2>
      <ul className="divide-y divide-line">
        {reports.map((report) => (
          <li key={report.id}>
            {report.key ? (
              <button
                type="button"
                onClick={() => open(`ticket=${report.id}`)}
                className="flex min-h-16 w-full items-center justify-between gap-3 py-3 text-start"
              >
                <Summary report={report} />
                <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />
              </button>
            ) : (
              <div className="py-3">
                <Summary report={report} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const Summary = ({ report }: { report: TrackReport }) => (
  <span className="min-w-0">
    <b className="block">{report.title}</b>
    <span className="block text-sm text-muted">
      {report.status}
      {report.replyBy && `، نرد قبل ${formatMoment(report.replyBy)}`}
      {report.isLate && "، تأخرنا عن موعدنا"}
    </span>
  </span>
);

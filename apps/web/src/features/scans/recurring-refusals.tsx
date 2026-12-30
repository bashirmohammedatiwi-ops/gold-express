import { MIN_SCAN_REFUSALS, type ScanRefusals } from "@dahab/shared";
import Link from "next/link";
import { Button, Panel, PanelTitle } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

export function RecurringRefusals({
  data,
  page,
  selected,
  hrefOf,
  onPage,
}: {
  data: ScanRefusals;
  page: number;
  selected: string;
  hrefOf: (code: string) => string;
  onPage: (page: number) => void;
}) {
  const { recurring, hasMoreCodes } = data;
  return (
    <Panel>
      <PanelTitle>تكرار الرفض لنفس الرمز</PanelTitle>
      <p className="px-5 pb-2 text-sm text-muted">
        {formatNumber(MIN_SCAN_REFUSALS)} مرات أو أكثر في الفترة المختارة، ولو اختلف السبب. اختر
        الرمز لمراجعة المحاولات.
      </p>
      {recurring.length === 0 && <p className="px-5 pb-4">لا رموز متكررة هنا.</p>}
      <ul className="px-2.5 pb-2">
        {recurring.map(({ code, count, lastAt }) => (
          <li key={code}>
            <Link
              prefetch={false}
              href={hrefOf(code)}
              aria-current={selected === code ? "true" : undefined}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-control p-2.5 hover:bg-sand aria-current:bg-brand-tint"
            >
              <bdi className="font-bold break-all text-link" dir="ltr">
                {code}
              </bdi>
              <span className="row-span-2 text-sm">
                مرات الرفض <b className="text-bad tabular-nums">{formatNumber(count)}</b>
              </span>
              <span className="text-xs text-muted">آخر رفض {formatMoment(lastAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {(page > 1 || hasMoreCodes) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
          <Button variant="secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>
            السابق
          </Button>
          <span>صفحة {formatNumber(page)}</span>
          <Button variant="secondary" disabled={!hasMoreCodes} onClick={() => onPage(page + 1)}>
            التالي
          </Button>
        </div>
      )}
    </Panel>
  );
}

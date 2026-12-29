import { REPORT_ROWS } from "@dahab/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** «1 إلى 50 من 812». لا يظهر لما تكفيه صفحة واحدة */
export function Pager({
  page,
  rows,
  onChange,
}: {
  /** كما في الرابط. فارغ: الأولى */
  page: string;
  rows: number;
  onChange: (page: string) => void;
}) {
  const now = Number(page) || 1;
  const last = Math.ceil(rows / REPORT_ROWS);
  if (last < 2) return null;
  const first = (now - 1) * REPORT_ROWS + 1;
  return (
    <nav aria-label="صفحات التقرير" className="flex items-center justify-between gap-3 p-4">
      <Button variant="quiet" disabled={now <= 1} onClick={() => onChange(String(now - 1))}>
        <ChevronRight aria-hidden className="size-4" />
        السابقة
      </Button>
      <span className="text-muted tabular-nums">
        {formatNumber(first)} إلى {formatNumber(Math.min(rows, first + REPORT_ROWS - 1))} من{" "}
        {formatNumber(rows)}
      </span>
      <Button variant="quiet" disabled={now >= last} onClick={() => onChange(String(now + 1))}>
        التالية
        <ChevronLeft aria-hidden className="size-4" />
      </Button>
    </nav>
  );
}

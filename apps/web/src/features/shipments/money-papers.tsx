import {
  type MoneyPaper,
  PAYOUT_STATUS_LABELS,
  PAYOUT_VIEW_CODES,
  PAYOUT_VIEWS,
  type PayoutStatus,
  type Shipment,
} from "@dahab/shared";
import Link from "next/link";
import { textLink } from "@/components/ui";
import { formatDate } from "@/lib/format";

type Paper = Shipment["money"]["papers"][number];

/** اسم المستند، وما فعله صاحبه: إذا انتهى، وإذا بدأ ولم ينته */
const PAPERS: Record<MoneyPaper, { label: string; done: string; open: string }> = {
  closing: { label: "استلام نقد المندوب", done: "عدّه", open: "يعدّه" },
  settlement: { label: "تسوية شركة التوصيل", done: "سوّاها", open: "سوّاها" },
  remit: { label: "توريد إلى الإدارة", done: "استلمه", open: "أرسله" },
  case: { label: "قضية توقفه", done: "تابعها", open: "يتابعها" },
  payout: { label: "دفعة التاجر", done: "سلّمها", open: "آخر من عمل عليها" },
};

/** المستندات التي مرّ بها مالها. الرابط لمن يحق له فتحه، وغيره يقرأ الرقم ليسأل عنه */
export function MoneyPapers({ shipment }: { shipment: Shipment }) {
  const { papers, payoutStatus } = shipment.money;
  if (papers.length === 0) return null;
  return (
    <ul aria-label="مستندات مالها" className="mt-1 grid gap-1">
      {papers.map((paper) => {
        const { label, done, open } = PAPERS[paper.kind];
        const name = `${label} ${paper.id}`;
        return (
          <li key={paper.kind}>
            {paper.opens ? (
              <Link href={hrefOf(paper, shipment)} className={textLink}>
                {name}
              </Link>
            ) : (
              <b className="font-semibold">{name}</b>
            )}
            <span className="block text-muted">
              {paper.kind === "payout" && payoutStatus && `${PAYOUT_STATUS_LABELS[payoutStatus]}، `}
              {paper.by && (
                <>
                  {paper.isDone ? done : open} <Person paper={paper} />،{" "}
                </>
              )}
              {formatDate(paper.at)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const Person = ({ paper: { by, byId } }: { paper: Paper }) =>
  byId ? (
    <Link href={`/users/${byId}`} className={textLink}>
      {by}
    </Link>
  ) : (
    by
  );

function hrefOf({ kind, id }: Paper, { carrier, money }: Shipment): string {
  switch (kind) {
    case "closing":
      return `/cash/${id}`;
    case "settlement":
      return `/carriers/${carrier?.id}/account`;
    case "remit":
      return `/remit/${id}`;
    case "case":
      return `/cases/${id}`;
    case "payout":
      return `/payouts?view=${viewOf(money.payoutStatus)}&id=${id}`;
  }
}

const viewOf = (status: PayoutStatus | null) =>
  PAYOUT_VIEW_CODES.find((view) => PAYOUT_VIEWS[view].some((one) => one === status)) ?? "done";

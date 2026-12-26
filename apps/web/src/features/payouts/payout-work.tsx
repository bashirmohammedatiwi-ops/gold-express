"use client";

import {
  PAYOUT_METHOD_LABELS,
  PAYOUT_REFUSALS,
  PAYOUT_STATUS_LABELS,
  type PayoutDetail,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  Badge,
  BigAmount,
  Lines,
  ListState,
  More,
  Notice,
  Panel,
  textLink,
  WorkPanel,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatNumber } from "@/lib/format";
import { payoutQuery } from "@/lib/money-queries";
import { DueNumber } from "./due-number";
import { PayoutActions } from "./payout-actions";

/** الدفعة المفتوحة: المبلغ وكيف يصل، ومن مرّت عليه، وما حُسب فيها، ثم الخطوة التالية */
export function PayoutWork({ id, onDone }: { id: number; onDone: () => void }) {
  const query = useQuery(payoutQuery(id));
  const { data: payout } = query;
  if (!payout) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <WorkPanel
      head={
        <div className="flex flex-wrap items-start justify-between gap-3">
          <BigAmount
            label={
              <Link href={`/merchants/${payout.merchantId}/money`} className={textLink}>
                {payout.merchantName}، {payout.branchName}
              </Link>
            }
          >
            {formatNumber(payout.amount)}
          </BigAmount>
          <div className="flex items-center gap-2.5">
            <Badge>{PAYOUT_STATUS_LABELS[payout.status]}</Badge>
            <DownloadButton name="payout" filters={{ id }} />
          </div>
        </div>
      }
      actions={payout.actions.length > 0 && <PayoutActions payout={payout} onDone={onDone} />}
    >
      <Lines items={steps(payout)} />
      {payout.ownerBy && (
        <Notice tone="warn">
          خرج من طلبها من عمله عند التاجر. تنتظر تأكيد صاحب الحساب حتى{" "}
          {formatMoment(payout.ownerBy)}، ثم تُلغى.
        </Notice>
      )}
      {payout.heldUntil && payout.actions.length > 0 && (
        <Notice tone="warn">
          غيّر التاجر من يستلم ماله أو رقم حسابه، فلا يخرج المبلغ قبل{" "}
          {formatMoment(payout.heldUntil)}.
        </Notice>
      )}
      {payout.needsSecond && payout.status === "reviewed" && (
        <Notice tone="warn">
          فوق حد الفرع. يوافق عليها مدير الفرع، ثم الإقليم أو الإدارة العامة.
        </Notice>
      )}
      <p className="text-base">{contentsOf(payout)}</p>
      <More label={`الشحنات: ${formatNumber(payout.lineCount)}`}>
        <Shipments payout={payout} />
        {payout.lines.length > 0 && payout.lines.length < payout.lineCount && (
          <p className="text-xs text-muted">
            هذه أقدم {formatNumber(payout.lines.length)} منها، وكلها في الملف عند «تنزيل».
          </p>
        )}
      </More>
    </WorkPanel>
  );
}

type Line = readonly [string, string];
const byWhom = (label: string, name: string | null): Line[] => (name ? [[label, name]] : []);

const steps = (payout: PayoutDetail): Line[] => [
  ["طريقة الاستلام", PAYOUT_METHOD_LABELS[payout.method]],
  [
    payout.isFromApp ? "طلبها من التطبيق" : "أعدّها",
    `${payout.preparedByName}، ${formatMoment(payout.createdAt)}`,
  ],
  ...byWhom("من يستلم", payout.receiverName ? null : payout.receivers.join("، أو ")),
  ...byWhom("راجعها", payout.reviewedByName),
  ...byWhom("وافق أولاً", payout.firstApprovedByName),
  ...byWhom("وافق", payout.approvedByName),
  ...byWhom("يحملها", payout.carrierName),
  ...byWhom("استلمها", payout.receiverName),
  ...byWhom("سبب الرفض", payout.refusal && PAYOUT_REFUSALS[payout.refusal]),
  ...byWhom("ملاحظة", payout.note),
];

/** جملة واحدة تكفي للسليمة، وما يخالف يُذكر بعدده */
function contentsOf({ earlyCount: early, takenCount: taken, replacesId }: PayoutDetail): string {
  const parts = [
    early === 0
      ? "وصل مال شحناتها كلها إلى الصندوق"
      : `لم يصل بعد مال ${formatNumber(early)} منها، وتُدفع عند التسليم`,
    taken === 0 ? "ولا دين على التاجر" : `وخُصم منها ${formatNumber(taken)} على التاجر`,
  ];
  const replaced = replacesId === null ? "" : ` جاءت بدل الدفعة ${replacesId} الملغاة.`;
  return `${parts.join("، ")}.${replaced}`;
}

const Shipments = ({ payout }: { payout: PayoutDetail }) => (
  <ul className="max-h-80 divide-y divide-line overflow-y-auto">
    {payout.lines.map((line) => (
      <li key={line.id} className="flex items-center justify-between gap-4 py-2">
        <span>
          <DueNumber due={line} />
          <span className="block text-xs text-muted">
            {line.recipientName}
            {line.merchantName && ` من ${line.merchantName}`}
            {line.isEarly && "، لم يصل نقدها"}
          </span>
        </span>
        <span className="font-semibold tabular-nums">{formatNumber(line.amount ?? 0)}</span>
      </li>
    ))}
  </ul>
);

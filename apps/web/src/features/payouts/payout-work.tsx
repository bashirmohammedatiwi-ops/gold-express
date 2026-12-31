"use client";

import {
  can,
  PAYOUT_METHOD_LABELS,
  PAYOUT_REFUSALS,
  PAYOUT_STATUS_LABELS,
  type PayoutDetail,
  type PermissionHolder,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, TriangleAlert } from "lucide-react";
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
import { useMoneyReader } from "@/lib/money-reader";
import { DueNumber } from "./due-number";
import { PayoutActions } from "./payout-actions";

/** الدفعة المفتوحة: المبلغ وكيف يصل، ومن مرّت عليه، وما حُسب فيها، ثم الخطوة التالية */
export function PayoutWork({
  id,
  onDone,
  branchId,
}: {
  branchId?: number | undefined;
  id: number;
  onDone: () => void;
}) {
  const reader = useMoneyReader();
  const { me } = reader;
  const query = useQuery(payoutQuery(id, reader));
  const payout = query.isSuccess ? query.data : undefined;
  if (
    payout &&
    (payout.id !== id ||
      (branchId !== undefined && branchId !== payout.branchId) ||
      (me.scope === "branch" && payout.branchId !== me.branchId))
  )
    return (
      <Notice tone="warn">
        <p role="alert">الدفعة غير متاحة في هذا الفرع.</p>
      </Notice>
    );
  if (!payout) {
    return (
      <Panel>
        <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <WorkPanel
      readFirst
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
            <DownloadButton name="payout" filters={{ id }} label="نزّل الورقة" />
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
      {approvedByReader(me, payout) && (
        <Notice tone="neutral">وافقت عليها أنت، فيدفعها موظف نقد غيرك.</Notice>
      )}
      <Checks payout={payout} />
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

/** يدفع عادةً، وغاب زر الدفع عن دفعة جاهزة: لا سبب له إلا أنه من وافق */
const approvedByReader = (
  me: PermissionHolder,
  { status, ownerBy, actions }: PayoutDetail,
): boolean =>
  status === "approved" &&
  ownerBy === null &&
  can(me, "payouts.prepare") &&
  can(me, "cash.receive") &&
  !actions.includes("hand_over") &&
  !actions.includes("send");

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

/** ما يُسأل عنه قبل دفع أي مبلغ. السليم أخضر، وما يخالف يُذكر بعدده */
function Checks({
  payout: { earlyCount: early, takenCount: taken, heldUntil, replacesId },
}: {
  payout: PayoutDetail;
}) {
  const checks = [
    early === 0
      ? { isGood: true, text: "وصل مال شحناتها كلها" }
      : { isGood: false, text: `لم يصل مال ${formatNumber(early)}، وتُدفع عند التسليم` },
    taken === 0
      ? { isGood: true, text: "لا دين على التاجر" }
      : { isGood: false, text: `خُصم منها ${formatNumber(taken)} على التاجر` },
    heldUntil === null
      ? { isGood: true, text: "المستلم لم يتغير" }
      : { isGood: false, text: "تغير المستلم" },
  ];
  return (
    <>
      <ul aria-label="فحوص الدفعة" className="flex flex-wrap gap-2.5 *:flex-1 *:basis-44">
        {checks.map(({ isGood, text }) => (
          <li
            key={text}
            className={clsx(
              "flex items-center gap-2 rounded-control px-3.5 py-2.5 font-semibold",
              isGood ? "bg-good-wash text-good" : "bg-gold-wash text-gold-text",
            )}
          >
            {isGood ? (
              <Check aria-hidden className="size-4.5 shrink-0" />
            ) : (
              <TriangleAlert aria-hidden className="size-4.5 shrink-0" />
            )}
            {text}
          </li>
        ))}
      </ul>
      {replacesId !== null && <p>جاءت بدل الدفعة {replacesId} الملغاة.</p>}
    </>
  );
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

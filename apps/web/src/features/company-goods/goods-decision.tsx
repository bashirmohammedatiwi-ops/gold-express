"use client";

import {
  averageOf,
  type CompanyGoodsFile,
  GOODS_ACTIONS,
  GOODS_DECISION_STATUSES,
  type GoodsDecision,
} from "@dahab/shared";
import { PhotoStrip } from "@/components/photo-strip";
import { Lines } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

/** القرار كما كُتب، مع أسعاره ومن وافق ومن نفذ */
export function DecisionLines({
  goods,
  decision,
}: {
  goods: CompanyGoodsFile;
  decision: GoodsDecision;
}) {
  const { action, status, note, recordPhotos } = decision;
  return (
    <section className="grid gap-3 rounded-panel bg-sand p-4">
      <h3 className="font-semibold">
        {GOODS_ACTIONS[action]}، {GOODS_DECISION_STATUSES[status]}
      </h3>
      <p className="wrap-anywhere">{note}</p>
      <Lines items={[...linesOf(decision), ...lossLines(goods, decision)]} />
      <PhotoStrip photos={recordPhotos} label="محضر الإتلاف" isPaper />
    </section>
  );
}

function linesOf(decision: GoodsDecision): [string, string][] {
  const { action, price, quotes, approvedBy, neededPeople, status } = decision;
  const { buyerName, buyerPhone, soldFor, doneByName, doneAt, witnessedByName } = decision;
  const lines: [string, string][] = [];
  if (action === "sell" && price !== null) {
    lines.push(["السعر", formatNumber(price)]);
    lines.push(["أسعار السوق", quotes.map(formatNumber).join("، ")]);
    lines.push(["متوسطها", formatNumber(Math.round(averageOf(quotes)))]);
  }
  lines.push(["حالتها", decision.isIntact ? "سليمة" : "متضررة"]);
  if (decision.isPerishable) lines.push(["تفسد", "نعم، فلا تنتظر"]);
  lines.push(["اقترحه", `${decision.proposedByName}، ${formatMoment(decision.proposedAt)}`]);
  if (approvedBy.length > 0) lines.push(["وافق", approvedBy.join("، ")]);
  if (status === "waiting" && neededPeople > approvedBy.length) {
    lines.push(["يوافق عليه", neededPeople > 1 ? "شخصان في الإدارة العامة" : "الإدارة العامة"]);
  }
  if (soldFor !== null) lines.push(["بيعت بـ", formatNumber(soldFor)]);
  if (buyerName) lines.push(["المشتري", `${buyerName}، ${buyerPhone ?? ""}`]);
  if (doneByName && doneAt) {
    lines.push([
      action === "sell" ? "استلم ثمنها" : "أتلفها",
      `${doneByName}، ${formatMoment(doneAt)}`,
    ]);
  }
  if (action === "destroy" && doneByName) {
    lines.push(["شهد عليه", witnessedByName ?? "ينتظر شخصاً من خارج الفرع"]);
  }
  return lines;
}

/** ما لا يعود إلينا إذا نُفذ القرار. آخر ما يُقرأ قبل الموافقة */
function lossLines(
  { cost, employeeBears, carrierBears }: CompanyGoodsFile,
  { action, price, status, doneAt }: GoodsDecision,
): [string, string][] {
  if (doneAt || !(status === "waiting" || status === "approved")) return [];
  const loss = Math.max(0, cost - employeeBears - carrierBears - (price ?? 0));
  return [[action === "sell" ? "نخسر بعد البيع" : "نخسر بعد الإتلاف", formatNumber(loss)]];
}

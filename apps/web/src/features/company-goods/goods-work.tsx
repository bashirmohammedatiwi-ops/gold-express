"use client";

import {
  type CompanyGoodsFile,
  can,
  formatDate,
  GOODS_ACTIONS,
  GOODS_DECISION_STATUSES,
  GOODS_STATUSES,
  GOODS_STEPS,
  type GoodsDecision,
  type GoodsStatus,
  type GoodsStep,
  PHOTO_TYPES,
} from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { FilePick } from "@/components/file-pick";
import { PhotoStrip } from "@/components/photo-strip";
import {
  Badge,
  BigAmount,
  Button,
  FormError,
  Lines,
  Notice,
  type Tone,
  WorkPanel,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { GoodsStepDialog } from "./goods-dialogs";

const TONES: Record<GoodsStatus, Tone> = {
  awaited: "warn",
  stored: "brand",
  theirs: "warn",
  given: "good",
  sold: "good",
  destroyed: "neutral",
  returned: "good",
  lost: "bad",
};
/** ما ينتظره العمل من صاحب الشاشة، لا ما يستطيعه فقط */
const PRESSING: readonly GoodsStep[] = [
  "receive",
  "propose",
  "approve",
  "sell",
  "destroy",
  "witness",
  "hand_over",
];

/** بضاعة واحدة: صورها، وما تقرر فيها، وما يحق لصاحب الشاشة. details ما يُطوى داخلها */
export function GoodsWork({ goods, details }: { goods: CompanyGoodsFile; details: ReactNode }) {
  const me = useMe();
  const [asked, setAsked] = useState<GoodsStep>();
  const { id, status, cost, decision, photos, waitsFor } = goods;
  const keepsPhotos =
    status === "stored" && (can(me, "compensations.propose") || can(me, "shipments.store"));
  const isDestroying =
    decision?.action === "destroy" && decision.status === "approved" && decision.doneAt === null;
  // لا قرار ولا محضر بلا صورة، فلا يُعرض زر سيُرفض
  const steps = goods.steps.filter(
    (step) =>
      !(step === "propose" && photos.length === 0) &&
      !(step === "destroy" && decision?.recordPhotos.length === 0),
  );
  const [first, second, ...others] = steps;
  const button = (step: GoodsStep, size: "main" | "normal", isFirst = false) => (
    <Button
      key={step}
      size={size}
      variant={isFirst && PRESSING.includes(step) ? "gold" : "secondary"}
      onClick={() => setAsked(step)}
    >
      {GOODS_STEPS[step]}
    </Button>
  );
  return (
    <WorkPanel
      readFirst
      actions={
        first && (
          <>
            {button(first, "main", true)}
            {second && button(second, "main")}
          </>
        )
      }
      more={others.length > 0 && others.map((step) => button(step, "normal"))}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <BigAmount label={`دفعنا عنها لـ${goods.merchantName}`}>{formatNumber(cost)}</BigAmount>
        <Badge tone={TONES[status]}>{GOODS_STATUSES[status]}</Badge>
      </div>
      {goods.description && <p className="text-lg wrap-anywhere">{goods.description}</p>}
      <PhotoStrip photos={photos} label="صور البضاعة" />
      {keepsPhotos && (
        <AddPhoto
          path={`/company-goods/${id}/photos`}
          label={photos.length === 0 ? "صوّرها" : "أضف صورة"}
          hint={photos.length === 0 ? "لا يُقترح بيعها ولا إتلافها قبل صورتها" : undefined}
        />
      )}
      {waitsFor && <Notice tone="warn">لا تُباع ولا تُتلف الآن: {waitsFor}.</Notice>}
      <Lines items={placeLines(goods)} />
      {decision && <DecisionLines decision={decision} />}
      {keepsPhotos && isDestroying && (
        <AddPhoto
          path={`/company-goods/${id}/photos?record=true`}
          label="صوّر محضر الإتلاف"
          hint="نزّل ملف البضاعة واطبعه، ووقّعه، ثم صوّره"
        />
      )}
      {decision?.soldFor && (
        <div>
          <DownloadButton name="goods-sale" filters={{ id }} label="وصل المشتري" />
        </div>
      )}
      {details}
      {asked && <GoodsStepDialog step={asked} goods={goods} onClose={() => setAsked(undefined)} />}
    </WorkPanel>
  );
}

function AddPhoto({
  path,
  label,
  hint,
}: {
  path: string;
  label: string;
  hint?: string | undefined;
}) {
  const save = useSave((file: File) => api(path, { method: "POST", body: file }));
  return (
    <div className="grid justify-items-start gap-2">
      <FilePick
        label={label}
        name={label}
        accept={PHOTO_TYPES.join()}
        busy={save.isPending}
        onPick={(file) => save.mutate(file)}
      />
      {hint && <p className="text-sm text-muted">{hint}</p>}
      <FormError error={save.error} />
    </div>
  );
}

function placeLines(goods: CompanyGoodsFile): [string, string][] {
  const { status, storeName, keeperName, carrierName, arriveBy, storedAt, freeAt } = goods;
  const lines: [string, string][] = [];
  if (storeName) lines.push(["المخزن", storeName]);
  if (keeperName) lines.push(["بعهدة", keeperName]);
  if (carrierName) lines.push(["شركة التوصيل", carrierName]);
  if (status === "awaited" && arriveBy) lines.push(["تصل قبل", formatDate(arriveBy)]);
  if (storedAt) lines.push(["في المخزن منذ", formatMoment(storedAt)]);
  if (status === "stored" && freeAt) lines.push(["يمكن بيعها من", formatDate(freeAt)]);
  return lines;
}

/** القرار كما كُتب، مع أسعاره ومن وافق ومن نفذ */
function DecisionLines({ decision }: { decision: GoodsDecision }) {
  const { action, status, note, recordPhotos } = decision;
  return (
    <section className="grid gap-3 rounded-panel bg-sand p-4">
      <h3 className="font-semibold">
        {GOODS_ACTIONS[action]}، {GOODS_DECISION_STATUSES[status]}
      </h3>
      <p className="wrap-anywhere">{note}</p>
      <Lines items={linesOf(decision)} />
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

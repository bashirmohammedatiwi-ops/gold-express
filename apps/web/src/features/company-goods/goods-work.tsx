"use client";

import {
  type CompanyGoodsFile,
  can,
  formatDate,
  GOODS_STATUSES,
  GOODS_STEPS,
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
import { DecisionLines } from "./goods-decision";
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
  const takesPhotos =
    status === "stored" && (can(me, "compensations.propose") || can(me, "shipments.store"));
  const needed = takesPhotos ? neededPhoto(goods) : undefined;
  const addPhoto = useSave(({ file, isRecord }: { file: File; isRecord: boolean }) =>
    api(`/company-goods/${id}/photos?record=${isRecord}`, { method: "POST", body: file }),
  );
  // الصورة تأخذ مكان الخطوة التي سترفض بدونها
  const steps = goods.steps.filter((step) => step !== needed?.step);
  // زران في البطاقة، والصورة أحدهما
  const shown = steps.slice(0, needed ? 1 : 2);
  const others = steps.slice(shown.length);
  const button = (step: GoodsStep, size: "main" | "normal", isFirst = false) => (
    <Button
      key={step}
      size={size}
      variant={isFirst && PRESSING.includes(step) ? "gold" : "secondary"}
      onClick={() => setAsked(step)}
    >
      {labelOf(step, goods)}
    </Button>
  );
  return (
    <WorkPanel
      readFirst
      actions={
        (needed || shown.length > 0) && (
          <>
            {needed && (
              <div className="grid">
                <FilePick
                  label={needed.label}
                  name={needed.label}
                  accept={PHOTO_TYPES.join()}
                  variant="gold"
                  size="main"
                  busy={addPhoto.isPending}
                  onPick={(file) => addPhoto.mutate({ file, isRecord: needed.step === "destroy" })}
                />
              </div>
            )}
            {shown.map((step, index) => button(step, "main", !needed && index === 0))}
            <FormError error={addPhoto.error} />
          </>
        )
      }
      more={others.length > 0 && others.map((step) => button(step, "normal"))}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <BigAmount label={`دفعنا عنها لـ${goods.merchantName} (د.ع)`}>
          {formatNumber(cost)}
        </BigAmount>
        <Badge tone={TONES[status]}>{GOODS_STATUSES[status]}</Badge>
      </div>
      {goods.description && <p className="text-lg wrap-anywhere">{goods.description}</p>}
      <PhotoStrip photos={photos} label="صور البضاعة" />
      {takesPhotos && photos.length > 0 && (
        <div>
          <FilePick
            label="أضف صورة"
            name="أضف صورة"
            accept={PHOTO_TYPES.join()}
            busy={addPhoto.isPending}
            onPick={(file) => addPhoto.mutate({ file, isRecord: false })}
          />
        </div>
      )}
      {waitsFor && <Notice tone="warn">لا تُباع ولا تُتلف الآن: {waitsFor}.</Notice>}
      <Lines items={placeLines(goods)} />
      {decision && <DecisionLines goods={goods} decision={decision} />}
      {decision?.soldFor && (
        <div>
          <DownloadButton name="goods-sale" filters={{ id }} label="وصل المشتري" />
        </div>
      )}
      {needed && <Notice tone="neutral">{needed.hint}</Notice>}
      {details}
      {asked && <GoodsStepDialog step={asked} goods={goods} onClose={() => setAsked(undefined)} />}
    </WorkPanel>
  );
}

/** بلا صورة لا يُقترح شيء، ولا يُسجَّل إتلاف. فالصورة هي الخطوة التالية */
function neededPhoto({ steps, photos, decision }: CompanyGoodsFile) {
  if (photos.length === 0) {
    return { step: "propose", label: "صوّرها", hint: "لا يُقترح بيعها ولا إتلافها قبل صورتها." };
  }
  if (steps.includes("destroy") && decision?.recordPhotos.length === 0) {
    return {
      step: "destroy",
      label: "صوّر محضر الإتلاف",
      hint: "نزّل ملف البضاعة واطبعه، ووقّعه، ثم صوّره.",
    };
  }
  return undefined;
}

/** الموافقة على مال، فالزر يقول على ماذا */
function labelOf(step: GoodsStep, { decision }: CompanyGoodsFile): string {
  if (step !== "approve" || !decision) return GOODS_STEPS[step];
  return decision.action === "sell"
    ? `وافق على بيعها بـ${formatNumber(decision.price ?? 0)}`
    : "وافق على إتلافها";
}

function placeLines(goods: CompanyGoodsFile): [string, string][] {
  const { status, storeName, keeperName, carrierName, arriveBy, storedAt, freeAt, waitsFor } =
    goods;
  const lines: [string, string][] = [];
  if (storeName) lines.push(["المخزن", storeName]);
  if (keeperName) lines.push(["بعهدة", keeperName]);
  if (carrierName) lines.push(["شركة التوصيل", carrierName]);
  if (status === "awaited" && arriveBy) lines.push(["تصل قبل", formatDate(arriveBy)]);
  if (storedAt) lines.push(["في المخزن منذ", formatMoment(storedAt)]);
  if (status === "stored" && freeAt && !waitsFor) {
    const isFree = Date.parse(freeAt) <= Date.now();
    lines.push(["يمكن بيعها", isFree ? "الآن" : `من ${formatDate(freeAt)}`]);
  }
  return lines;
}

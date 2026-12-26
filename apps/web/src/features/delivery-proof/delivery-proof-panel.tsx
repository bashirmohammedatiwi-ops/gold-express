"use client";

import { CODE_WAYS, type DeliveryProof } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PhotoStrip } from "@/components/photo-strip";
import { Notice, Panel, PanelTitle } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { deliveryProofQuery } from "@/lib/work-queries";
import { HelpCourier } from "./help-courier";

/** كيف ثبت أنها وصلت صاحبها، ومساعدة المندوب إذا لم يصله الرمز وهو عند الباب */
export function DeliveryProofPanel({ number }: { number: string }) {
  const { data } = useQuery(deliveryProofQuery(number));
  if (!data) return null;
  const { need, code, codes, photos, mayHelp } = data;
  const used = codes.filter(({ usedAt }) => usedAt !== null);
  if (need === "none" && used.length === 0 && photos.length === 0) return null;
  const isWaiting = need === "code" && code === null;
  return (
    <Panel waiting={isWaiting && mayHelp}>
      <PanelTitle>إثبات التسليم</PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        {need !== "none" && !code && <p>{NEEDS[need]}</p>}
        <Used used={used} />
        <Photos photos={photos} />
        {isWaiting && mayHelp && <HelpCourier number={number} />}
      </div>
    </Panel>
  );
}

const NEEDS = {
  code: "لا تُسلَّم بلا رمز يقرؤه الزبون للمندوب.",
  code_or_photo: "تُسلَّم برمز الزبون، أو بصورة يلتقطها المندوب.",
} as const;

function Used({ used }: { used: DeliveryProof["codes"] }) {
  return used.map(({ way, usedAt, issuedByName }) => (
    <p key={`${way} ${usedAt}`}>
      <b className="block">{CODE_WAYS[way]}</b>
      <span className="text-sm text-muted">
        {[issuedByName && `أصدره ${issuedByName}`, usedAt && `كُتب ${formatMoment(usedAt)}`]
          .filter(Boolean)
          .join("، ")}
      </span>
    </p>
  ));
}

function Photos({ photos }: { photos: DeliveryProof["photos"] }) {
  const arrived = photos.flatMap(({ id, ...photo }) =>
    id === null ? [] : { ...photo, id, alsoInTicket: null },
  );
  const awaited = photos.length - arrived.length;
  return (
    <>
      <PhotoStrip photos={arrived} />
      {awaited > 0 && (
        <Notice tone="warn">
          {awaited === 1 ? "صورة" : `${formatNumber(awaited)} صور`} ما زالت في هاتف المندوب، وتصل
          عندما يتصل بالإنترنت.
        </Notice>
      )}
    </>
  );
}

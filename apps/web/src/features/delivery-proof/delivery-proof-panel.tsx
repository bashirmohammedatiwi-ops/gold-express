"use client";

import { CODE_WAYS, type DeliveryProof } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PackedPhotos, PhotoStrip } from "@/components/photo-strip";
import { Notice, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { mapOf } from "@/lib/map";
import { useTicketScope } from "@/lib/ticket-scope";
import { deliveryProofQuery } from "@/lib/work-queries";
import { HelpCourier } from "./help-courier";

/** كيف ثبت أنها وصلت صاحبها، ومساعدة المندوب إذا لم يصله الرمز وهو عند الباب */
export function DeliveryProofPanel({ number }: { number: string }) {
  const scope = useTicketScope();
  const base = deliveryProofQuery(number);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: !!scope });
  const data = scope && query.isSuccess ? query.data : undefined;
  if (!data) return null;
  const { need, code, codes, photos, packed, delivered, mayHelp } = data;
  const used = codes.filter(({ usedAt }) => usedAt !== null);
  if (need === "none" && !delivered && used.length + photos.length + packed.length === 0) {
    return null;
  }
  const isWaiting = need === "code" && code === null;
  return (
    <Panel waiting={isWaiting && mayHelp}>
      <PanelTitle>إثبات التسليم</PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        {need !== "none" && !code && <p>{NEEDS[need]}</p>}
        <Used used={used} />
        <Photos photos={photos} />
        <PackedPhotos photos={packed} />
        {delivered && <Delivered at={delivered} />}
        {isWaiting && mayHelp && <HelpCourier number={number} />}
      </div>
    </Panel>
  );
}

const NEEDS = {
  code: "لا تُسلَّم بلا رمز يقرؤه الزبون للمندوب.",
  code_or_photo: "تُسلَّم برمز الزبون، أو بصورة يلتقطها المندوب.",
} as const;

function Delivered({ at }: { at: NonNullable<DeliveryProof["delivered"]> }) {
  const { place, meters, isFar } = at;
  if (place === null) return <Notice tone="warn">سلّمها بلا موقع. لم يعطه هاتف المندوب.</Notice>;
  return (
    <div className="grid justify-items-start gap-2">
      {isFar && meters !== null ? (
        <Notice tone="warn">
          سُلّمت على بُعد {formatNumber(meters)} متر من مكان الزبون المعروف. اتصل به وتأكد.
        </Notice>
      ) : (
        <p>
          {meters === null
            ? "أول مرة نعرف مكان هذا الزبون."
            : `سُلّمت عند مكان الزبون المعروف، والفرق ${formatNumber(meters)} متر.`}
        </p>
      )}
      <a href={mapOf(place)} target="_blank" rel="noreferrer" className={textLink}>
        مكان التسليم على الخريطة
      </a>
    </div>
  );
}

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
  const arrived = photos.flatMap(({ id, ...photo }) => (id === null ? [] : { ...photo, id }));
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

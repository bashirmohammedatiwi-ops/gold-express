"use client";

import { Button, Dialog } from "@/components/ui";
import type { OtherTripAsked } from "./use-scanner";

/** الماسح ينهي كل رقم بـEnter. لو كان التركيز على «نعم» لاستلمتها مسحة الشحنة التالية */
const awayFromButtons = (node: HTMLElement | null) => node?.focus();

/** وصلت إلينا، لكن في رحلة أخرى. تُستلم من رحلتها إذا كانت في اليد فعلاً */
export function OtherTripDialog({
  asked: { code, message, trip },
  onAccept,
  onClose,
}: {
  asked: OtherTripAsked;
  onAccept: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="هل تستلمها الآن؟" description={message} onClose={onClose}>
      <dl
        ref={awayFromButtons}
        tabIndex={-1}
        className="outline-none grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-control bg-sand px-4 py-3"
      >
        <dt className="text-muted">الرقم</dt>
        <dd className="font-semibold">
          <bdi dir="ltr">{code}</bdi>
        </dd>
        <dt className="text-muted">السائق</dt>
        <dd className="font-semibold">{trip.driverName}</dd>
      </dl>
      <p className="pt-3 text-muted">إذا استلمتها تُحسب واصلة في رحلتها، ولا تتغير هذه الرحلة.</p>
      <div className="grid gap-2.5 pt-4 sm:grid-cols-2">
        <Button size="main" onClick={onAccept}>
          نعم، أستلمها
        </Button>
        <Button size="main" variant="secondary" onClick={onClose}>
          لا، أضعها جانباً
        </Button>
      </div>
    </Dialog>
  );
}

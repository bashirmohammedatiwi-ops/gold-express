"use client";

import type { OwnPackingCheck } from "@dahab/shared";
import { PackageOpen } from "lucide-react";
import { Button, Callout, FormError } from "@/components/ui";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OWN_PHOTOS } from "../photos/photo-picker";

/** المندوب واقف عنده، ويرى تغليف واحد ضعيفاً. يعيده، أو يرسله وهو يعرف ما عليه */
export function PackingAsk({ check, isFirst }: { check: OwnPackingCheck; isFirst: boolean }) {
  const save = useSave((agrees: boolean) => send(`/pickup-checks/${check.id}`, { agrees }));
  const name = check.recipientName ?? check.number;
  return (
    <Callout
      icon={PackageOpen}
      title={`تغليف ضعيف: طلب ${name}`}
      detail={
        <>
          <p>
            عند المندوب {check.courierName} الآن{check.storeName && `، ${check.storeName}`}. إذا
            أرسلته هكذا وتلف بسبب التغليف فلا تعويض عنه.
          </p>
          {check.photoId === null ? (
            <p className="text-muted">الصورة في الطريق إليك.</p>
          ) : (
            // biome-ignore lint/performance/noImgElement: صورة خاصة تحتاج الجلسة
            <img
              src={`${OWN_PHOTOS}/${check.photoId}?size=small`}
              alt={`تغليف طلب ${name}`}
              className="mt-2 size-32 rounded-control object-cover"
            />
          )}
          <FormError error={save.error} />
        </>
      }
      actions={
        <>
          <Button
            variant={isFirst ? "gold" : "primary"}
            busy={save.isPending}
            onClick={() => save.mutate(false)}
          >
            أعيد تغليفه
          </Button>
          <Button variant="secondary" disabled={save.isPending} onClick={() => save.mutate(true)}>
            أرسله هكذا
          </Button>
        </>
      }
    />
  );
}

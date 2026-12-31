"use client";

import {
  type GoodsAsked,
  needsGoodsPhoto,
  orderNumbers,
  type ParcelPlace,
  type Sibling,
} from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, Notice } from "@/components/ui";
import { formObject, numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { OneParcelFields } from "./more-parcels";
import { type MoreParcel, NO_PARCEL, parcelBody } from "./use-more-parcels";

interface Added {
  number: string;
  parcel: ParcelPlace | null;
  siblings: readonly Sibling[];
}

/** طرد يزيد على طلب محفوظ، من لوحتنا ومن بوابة التاجر. بعده تُطبع الملصقات، لأن عددها تغيّر */
export function AddParcelDialog({
  no,
  asked,
  isOwn = false,
  send,
  photos,
  print,
  onClose,
}: {
  /** رقم الطرد الجديد في الطلب */
  no: number;
  asked: GoodsAsked | undefined;
  isOwn?: boolean;
  send: (body: object) => Promise<Added>;
  /** صور البضاعة إذا طلبها الفرع */
  photos: (state: { isNeeded: boolean; error: string | undefined }) => ReactNode;
  print: (numbers: string[]) => ReactNode;
  onClose: () => void;
}) {
  // ثابت ما دامت النافذة مفتوحة، فإعادة الإرسال عند انقطاع الإنترنت لا تضيف طردين
  const [requestId] = useState(() => crypto.randomUUID());
  const [parcel, setParcel] = useState<MoreParcel>({ id: requestId, ...NO_PARCEL });
  const save = useSave((body: object) => send({ requestId, ...body }));
  const errors = fieldErrors(save.error);
  if (save.data) {
    return (
      <Dialog title={`أُضيف الطرد ${no}`} onClose={onClose}>
        <div className="grid gap-4">
          <Notice tone="warn">
            تغيّر العدد المكتوب على الملصقات: صار «من {no}». اطبعها كلها، وضعها مكان القديمة.
          </Notice>
          <div className="grid gap-2.5 sm:flex sm:*:flex-1">
            {print(orderNumbers(save.data))}
            <Button variant="secondary" onClick={onClose}>
              أغلق
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }
  const goods = {
    codAmount: Number(parcel.codAmount),
    declaredValue: numberOrNull(parcel.declaredValue),
  };
  const isNeeded = !!asked && parcel.codAmount !== "" && needsGoodsPhoto(asked, goods);
  return (
    <Dialog
      title={`الطرد ${no} من الطلب نفسه`}
      description="للزبون نفسه وعنوانه، ولا أجرة توصيل ثانية"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          formObject(event);
          save.mutate(parcelBody(parcel));
        }}
        className="grid gap-4"
      >
        <OneParcelFields
          isAlone
          parcel={parcel}
          asked={asked}
          isOwn={isOwn}
          errorOf={(name) => errors[name]}
          onWrite={(now) => setParcel({ ...parcel, ...now })}
        />
        {asked && asked.photo !== "off" && photos({ isNeeded, error: errors.photoIds })}
        <FormActions save={save} label={`أضف الطرد ${no}`} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

"use client";

import { GOVERNORATES, type Governorate } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GovernorateField } from "@/components/choices";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  More,
  Notice,
  SelectField,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { ownAreasQuery } from "../orders/queries";

/** الجديد يُفتح حسابه الآن. ومن له حساب عندنا يُسأل هو، فلا يرى الشريك شيئاً قبل جوابه */
export function AddMerchant({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [governorate, setGovernorate] = useState("");
  const [waiting, setWaiting] = useState("");
  const areas = useQuery(ownAreasQuery).data ?? [];
  const save = useSave((body: object) =>
    send<{ merchantId: number | null }>("/partner/merchants", body),
  );
  const errors = fieldErrors(save.error);
  if (waiting) {
    return (
      <Dialog title="ينتظر موافقته" onClose={onClose}>
        <div className="grid gap-4">
          <Notice tone="brand">
            لـ{waiting} حساب عندنا من قبل. سألناه في تطبيقه هل تعمل باسمه، وتراه بين تجارك بعد أن
            يوافق.
          </Notice>
          <Button onClick={() => router.replace("/partner?view=waiting")}>اعرض المنتظرين</Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      title="أضف تاجراً"
      description="نفتح له حساباً عندنا، وترسل طلباته باسمه."
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { name = "", phone, area, address, goods, reference } = formObject(event);
          const body = {
            ...{ name, phone, province: GOVERNORATES[governorate as Governorate] },
            ...(area && { area }),
            ...(address && { address }),
            ...(goods && { goods_type: goods }),
            ...(reference && { reference }),
          };
          save.mutate(body, {
            onSuccess: ({ merchantId }) => {
              if (merchantId === null) setWaiting(name);
              else router.push(`/partner/${merchantId}`);
            },
          });
        }}
      >
        <TextField
          label="اسم متجره"
          name="name"
          required
          minLength={2}
          hint="يُكتب على الملصق ويقرؤه الزبون"
          error={errors.name}
        />
        <TextField
          label="هاتف صاحبه"
          name="phone"
          type="tel"
          dir="ltr"
          placeholder="0770 123 4567"
          required
          hint="يدخل به تطبيقنا ويرى طلباته هو أيضاً"
          error={errors.phone}
        />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <GovernorateField
            value={governorate}
            onChange={(event) => setGovernorate(event.target.value)}
            error={errors.province}
          />
          <SelectField label="المنطقة" name="area" disabled={!governorate} error={errors.area}>
            <option value="">لا أعرفها</option>
            {areas
              .filter((area) => area.governorate === governorate)
              .map(({ id, name }) => (
                <option key={id}>{name}</option>
              ))}
          </SelectField>
        </div>
        <TextField
          label="أين نستلم منه؟"
          name="address"
          placeholder="مثل: شارع السوق، قرب المصرف"
          error={errors.address}
        />
        <More label="اختياري">
          <div className="grid items-start gap-4 pb-2 sm:grid-cols-2">
            <TextField label="ماذا يبيع؟" name="goods" error={errors.goods_type} />
            <TextField
              label="رقمه عندك"
              name="reference"
              hint="كما في نظامك. بلا رقم يكفي هاتفه"
              error={errors.reference}
            />
          </div>
        </More>
        <FormActions save={save} label="أضفه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

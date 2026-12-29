"use client";

import { CARRIER_SYSTEMS, type CarrierFile, type CarrierLink, speaksOurWords } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { RadioCards } from "@/components/radio-cards";
import {
  Button,
  ButtonLink,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { LINK_OPTIONS } from "./setup-steps";

/** كيف تصلنا أخبارها. مفتاحها عندنا مشفر، فلا يُعرض بعد حفظه */
export function CarrierLinkForm({ carrier }: { carrier: CarrierFile }) {
  const [link, setLink] = useState<CarrierLink>(carrier.link);
  const save = useSave((body: object) => api(`/carriers/${carrier.id}`, { method: "PATCH", body }));
  const errors = fieldErrors(save.error);
  return (
    <Panel>
      <form
        onSubmit={(event) => {
          const { secret, system, baseUrl } = formObject(event);
          const access = { system, baseUrl, ...(secret && { secret }) };
          save.mutate({ link, ...(link === "api" && access) });
        }}
        className="flex flex-col gap-4 p-5"
      >
        <RadioCards
          title="ربطها: كيف تصلنا حالاتها؟"
          name="link"
          options={LINK_OPTIONS}
          chosen={link}
          onChoose={setLink}
          error={errors.link}
        />
        {link === "api" && <SystemFields carrier={carrier} errors={errors} />}
        {link === "theirs" && (
          <Notice tone="neutral">
            تنشئ الشركة مفتاحها بنفسها من شاشة الربط في حسابها عندنا، فلا يمر بنا. ودليلها قسم
            «شركات التوصيل» في صفحة المطورين.
          </Notice>
        )}
        {link === "portal" && (
          <Notice tone="neutral">
            تؤكد الشركة ما استلمته وتسجل ما يحدث من بوابتها، فلا تسجله المتابعة عنها. أضف من يدخلها
            من «من يدخل بوابتها».
          </Notice>
        )}
        {link === "manual" && (
          <Notice tone="neutral">
            يوقّع مندوبها على قائمة التسليم، وتسجل المتابعة ما تقوله بالهاتف.
          </Notice>
        )}
        <FormError error={save.error} />
        <div className="flex flex-wrap gap-2.5">
          <Button type="submit" variant="secondary" busy={save.isPending}>
            احفظ الربط
          </Button>
          {carrier.link !== "manual" && !speaksOurWords(carrier.link) && (
            <ButtonLink href={`/carriers/${carrier.id}/statuses`} variant="quiet">
              معاني حالاتها
            </ButtonLink>
          )}
          {link === "theirs" && (
            <ButtonLink href="/developers#carriers" variant="quiet">
              الدليل
            </ButtonLink>
          )}
        </div>
      </form>
    </Panel>
  );
}

function SystemFields({
  carrier: { system, baseUrl, hasSecret },
  errors,
}: {
  carrier: CarrierFile;
  errors: Record<string, string>;
}) {
  return (
    <>
      <SelectField
        label="شكل نظامها"
        name="system"
        required
        defaultValue={system ?? ""}
        hint="كل نظام جديد يحتاج موصّلاً نكتبه له"
        error={errors.system}
      >
        <ChooseOption />
        <LabelOptions labels={CARRIER_SYSTEMS} />
      </SelectField>
      <TextField
        label="عنوان نظامها"
        name="baseUrl"
        type="url"
        dir="ltr"
        required
        placeholder="https://"
        defaultValue={baseUrl ?? ""}
        error={errors.baseUrl}
      />
      <TextField
        label="مفتاحنا عندها"
        name="secret"
        type="password"
        dir="ltr"
        autoComplete="off"
        required={!hasSecret}
        hint={hasSecret ? "محفوظ مشفراً. اكتبه فقط إذا تغيّر." : "يُحفظ مشفراً ولا يُعرض بعدها"}
        error={errors.secret}
      />
    </>
  );
}

"use client";

import type { CarrierFile, CarrierLink } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BranchField } from "@/components/choices";
import { Page } from "@/components/page";
import { RadioCards } from "@/components/radio-cards";
import { StepsLine } from "@/components/steps-line";
import {
  Button,
  ButtonLink,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { LINK_OPTIONS, setupSteps } from "./setup-steps";

/** أول الخطوات الخمس. بعدها تُفتح بقيتها في صفحة إعدادها، ولا تعمل قبل أن تكتمل */
export function NewCarrier() {
  const router = useRouter();
  const [link, setLink] = useState<CarrierLink>();
  const save = useSave((body: object) =>
    api<Pick<CarrierFile, "id">>("/carriers", { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Page
      title="شركة توصيل جديدة"
      back={{ href: "/carriers", label: "رجوع إلى الشركات" }}
      search={false}
      header={<StepsLine label="خطوات إضافتها" steps={setupSteps(null)} />}
    >
      <form
        onSubmit={(event) => {
          const { name, phone, branchId } = formObject(event);
          save.mutate(
            { name, phone, branchId: Number(branchId), link },
            { onSuccess: ({ id }) => router.replace(`/carriers/${id}/setup`) },
          );
        }}
        className="flex flex-col gap-5"
      >
        <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
          <Panel>
            <PanelTitle>بياناتها</PanelTitle>
            <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
              <TextField label="اسم الشركة" name="name" required error={errors.name} />
              <TextField
                label="هاتف من يسوّي الحساب"
                name="phone"
                type="tel"
                dir="ltr"
                required
                error={errors.phone}
              />
              <BranchField
                label="الفرع الذي يستلم منها"
                hint="ما ترسله إلينا يدخل منه"
                error={errors.branchId}
              />
            </div>
          </Panel>
          <Panel className="bg-sand!">
            <div className="p-5">
              <RadioCards
                title="كيف تصلنا حالاتها؟"
                name="link"
                options={LINK_OPTIONS}
                chosen={link}
                onChoose={setLink}
                error={errors.link}
              />
            </div>
          </Panel>
        </div>
        <FormError error={save.error} />
        <div className="flex flex-wrap gap-2.5 *:flex-1">
          <Button type="submit" size="main" busy={save.isPending}>
            احفظ، والتالي
          </Button>
          <ButtonLink href="/carriers" size="main">
            رجوع
          </ButtonLink>
        </div>
      </form>
    </Page>
  );
}

"use client";

import { CARRIER_NEEDS, type CarrierFile } from "@dahab/shared";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { StepsLine } from "@/components/steps-line";
import {
  AmountField,
  Button,
  ButtonLink,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { CarrierLinkForm } from "./carrier-link-form";
import { CarrierPrices } from "./carrier-prices";
import { CarrierUserList } from "./carrier-users";
import { setupSteps } from "./setup-steps";
import { backToFile } from "./with-carrier";

/** كل ما اتفقنا عليه مع الشركة. كل بطاقة تُحفظ وحدها، والرأس يقول ما بقي */
export function CarrierSetup({ carrier }: { carrier: CarrierFile }) {
  if (!carrier.can.manage) {
    return (
      <Page title={carrier.name} back={backToFile(carrier)}>
        <Notice tone="neutral">الاتفاق مع الشركات للإدارة العامة.</Notice>
      </Page>
    );
  }
  return (
    <Page
      title={`إعداد ${carrier.name}`}
      back={backToFile(carrier)}
      actions={<ButtonLink href={`/merchants/${carrier.id}`}>حسابها كمرسِلة</ButtonLink>}
      header={<StepsLine label="خطوات إعدادها" steps={setupSteps(carrier)} />}
    >
      <CarrierPrices carrier={carrier} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-5">
          <CarrierLinkForm carrier={carrier} />
          <Users carrier={carrier} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Ceiling carrier={carrier} />
          <Working carrier={carrier} />
        </div>
      </div>
    </Page>
  );
}

/** أول من يدخل يضيفه موظفنا، ثم يضيف مديرها من يعمل معه */
function Users({ carrier: { id } }: { carrier: CarrierFile }) {
  const [isAdding, setAdding] = useState(false);
  return (
    <Panel id="users">
      <PanelTitle
        aside={
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden className="size-4.5" />
            مستخدم جديد
          </Button>
        }
      >
        من يدخل بوابتها
      </PanelTitle>
      <CarrierUserList
        path={`/carriers/${id}/users`}
        isAdding={isAdding}
        onAddingClose={() => setAdding(false)}
      />
    </Panel>
  );
}

function Ceiling({ carrier: { id, debtCeiling } }: { carrier: CarrierFile }) {
  const save = useSave((body: object) => api(`/carriers/${id}`, { method: "PATCH", body }));
  return (
    <Panel>
      <PanelTitle>حد دينها</PanelTitle>
      <form
        onSubmit={(event) =>
          save.mutate({ debtCeiling: numberOrNull(formObject(event).debtCeiling) })
        }
        className="flex flex-col gap-4 px-5 pb-5"
      >
        <AmountField
          label="أكثر ما يكون عندها من مالنا (د.ع)"
          name="debtCeiling"
          min={1}
          defaultValue={debtCeiling ?? ""}
          hint="يشمل ما عليها ومبالغ ما بعهدتها. عنده يتوقف الإرسال وحده."
          error={fieldErrors(save.error).debtCeiling}
        />
        <FormError error={save.error} />
        <Button type="submit" variant="secondary" busy={save.isPending}>
          احفظ الحد
        </Button>
      </form>
    </Panel>
  );
}

function Working({ carrier: { id, needs, state } }: { carrier: CarrierFile }) {
  const works = state === "working" || state === "full";
  const save = useSave(() =>
    api(`/carriers/${id}/${works ? "stop" : "start"}`, { method: "POST" }),
  );
  return (
    <Panel waiting={!works && needs.length === 0}>
      <PanelTitle>{works ? "تعمل الآن" : "تبدأ العمل"}</PanelTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        {needs.length > 0 && (
          <Notice tone="warn">بقي: {needs.map((need) => CARRIER_NEEDS[need]).join("، ")}.</Notice>
        )}
        <p className="text-muted">
          {works
            ? "إذا أوقفتها لا يخرج إليها جديد. ما بعهدتها يكمل طريقه، وحسابه يبقى."
            : "بعدها تظهر شحنات محافظاتها على رف المخزن لتُسلَّم لها."}
        </p>
        <FormError error={save.error} />
        <Button
          variant={works ? "danger" : "gold"}
          disabled={!works && needs.length > 0}
          busy={save.isPending}
          onClick={() => save.mutate(undefined)}
        >
          {works ? "أوقف الإرسال إليها" : "ابدأ العمل معها"}
        </Button>
      </div>
    </Panel>
  );
}

"use client";

import {
  BRANCH_NEED_CODES,
  BRANCH_NEEDS,
  type BranchNeed,
  type BranchOpened,
  type BranchStage,
  can,
  counted,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { PasswordDialog } from "@/components/password-dialog";
import {
  Button,
  FormActions,
  fieldErrors,
  Panel,
  PanelTitle,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { branchesQuery, regionsQuery, useMe, useSave } from "@/lib/queries";
import { AreasDialog } from "./areas-dialog";
import { BranchFields } from "./branch-fields";
import { NeedList } from "./need-list";
import { type NewRoute, RoutesPanel } from "./new-routes";

const ZONES = [
  ["newCenter", "مناطق جديدة في المركز (اختياري)", true],
  ["newOutskirts", "مناطق جديدة في الأطراف (اختياري)", false],
] as const;
/** كل سطر منطقة */
const newAreasOf = (fields: Record<string, string>) =>
  ZONES.flatMap(([name, , isCenter]) =>
    (fields[name] ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((area) => ({ governorate: fields.governorate, name: area, isCenter })),
  );
/** حسابه اختياري، وما بدأت كتابته يُفحص كاملاً */
const personOf = (fields: Record<string, string>, part: string) => {
  const [fullName = "", phone = ""] = [fields[`${part}Name`], fields[`${part}Phone`]];
  return fullName.trim() || phone.trim() ? { fullName, phone } : null;
};

/** يُضاف من صفحة الفرع، فلا يظهر هنا كأنه يُكتب في هذا النموذج */
const AFTER: readonly BranchNeed[] = ["store", "cashier", "prices"];
/** ما يُكتب في النموذج، ومعه اللازم بعده. نصائح ما بعد البداية في صفحة الفرع */
const SHOWN = BRANCH_NEED_CODES.filter(
  (need) => !BRANCH_NEEDS[need].isAdvice || ["routes", "phone", "emergency"].includes(need),
);

/** فرع جديد كاملاً: بياناته وأول موظفيه ومساراته ومناطقه وأرقامه. تُحفظ معاً أو لا يُحفظ شيء */
export function OpenBranch() {
  const me = useMe();
  const router = useRouter();
  const regions = useQuery(regionsQuery).data;
  const branches = useQuery(branchesQuery).data ?? [];
  const [stage, setStage] = useState<BranchStage>("not_started");
  const [routes, setRoutes] = useState<NewRoute[]>([]);
  const [areas, setAreas] = useState<ReadonlySet<number>>(new Set());
  const [isChoosing, setChoosing] = useState(false);
  /** ما كُتب حتى الآن، لقائمة ما ينقص بجانب النموذج */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState<BranchOpened>();
  const save = useSave((body: object) => api<BranchOpened>("/branches", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const sent = newAreasOf(typed);
  const areaError = Object.entries(errors).find(([field]) => field.startsWith("newAreas."));
  const wrongArea = areaError && sent[Number(areaError[0].split(".")[1])];

  const done = ({ id }: { id: number }) => router.push(`/branches/${id}`);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const fields = formObject(event);
    save.mutate(
      {
        ...{ name: fields.name, code: fields.code, governorate: fields.governorate, stage },
        ...{ phone: fields.phone, emergencyPhone: fields.emergencyPhone, address: fields.address },
        regionId: numberOrNull(fields.regionId),
        manager: personOf(fields, "manager"),
        linkCourier: personOf(fields, "courier"),
        routes: routes.map(({ branchName: _, ...route }) => route),
        areasAtOpening: [...areas],
        newAreas: newAreasOf(fields),
        rulesFrom: numberOrNull(fields.rulesFrom),
      },
      {
        onSuccess: (branch) => (branch.accounts.length > 0 ? setOpened(branch) : done(branch)),
      },
    );
  };
  const account = opened?.accounts[0];

  if (!regions) return null;
  return (
    <Page title="فرع جديد" back={{ href: "/branches", label: "رجوع" }}>
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
        <form
          onSubmit={submit}
          onChange={(event) =>
            setTyped(
              Object.fromEntries(
                [...new FormData(event.currentTarget)].map(([name, value]) => [
                  name,
                  String(value),
                ]),
              ),
            )
          }
          className="flex min-w-0 flex-col gap-4.5"
        >
          <BranchFields {...{ branch: null, regions, stage, errors }} onStage={setStage} />
          {can(me, "users.write") && <PeoplePanel errors={errors} />}
          <RoutesPanel routes={routes} onChange={setRoutes} errors={errors} />
          {can(me, "prices.write") && (
            <Panel>
              <PanelTitle
                aside={
                  <Button variant="secondary" onClick={() => setChoosing(true)}>
                    {areas.size === 0 ? "اختر المناطق" : "غيّر المناطق"}
                  </Button>
                }
              >
                المناطق
              </PanelTitle>
              <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
                <div className="text-sm text-muted sm:col-span-2">
                  <p>
                    {areas.size === 0
                      ? "اختر من المناطق المسجلة ما يصير له، واكتب الجديدة: كل منطقة في سطر."
                      : `اخترت ${counted(areas.size, "area", "object")} من المسجلة. تبقى عند فروعها حتى يبدأ.`}
                  </p>
                  {errors.areasAtOpening && <p className="text-bad">{errors.areasAtOpening}</p>}
                </div>
                {ZONES.map(([name, label, isCenter]) => (
                  <TextArea
                    key={name}
                    label={label}
                    name={name}
                    error={
                      wrongArea?.isCenter === isCenter
                        ? `${wrongArea.name}: ${areaError?.[1]}`
                        : undefined
                    }
                  />
                ))}
              </div>
            </Panel>
          )}
          {can(me, "work_rules.write") && (
            <Panel className="p-5">
              <SelectField
                label="أرقام العمل"
                name="rulesFrom"
                defaultValue=""
                hint="المهل والحدود وعمولة المندوب والعطلة الأسبوعية. تغيّرها له وحده بعد الحفظ"
                error={errors.rulesFrom}
              >
                <option value="">أرقام الشركة</option>
                <NamedOptions
                  items={branches.map(({ id, name }) => ({ id, name: `انسخها من ${name}` }))}
                />
              </SelectField>
            </Panel>
          )}
          <FormActions save={save} label="فتح الفرع" onCancel={() => router.push("/branches")} />
        </form>
        <Needs
          typed={typed}
          hasRoutes={routes.some(({ bothWays }) => bothWays)}
          hasAreas={areas.size > 0}
        />
      </div>
      {isChoosing && (
        <AreasDialog
          governorate={typed.governorate ?? ""}
          chosen={areas}
          onChoose={(chosen) => {
            setAreas(chosen);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}
      {opened && account && (
        <PasswordDialog
          key={account.phone}
          name={account.fullName}
          phone={account.phone}
          password={account.temporaryPassword}
          onClose={() => {
            const accounts = opened.accounts.slice(1);
            if (accounts.length > 0) setOpened({ ...opened, accounts });
            else done(opened);
          }}
        />
      )}
    </Page>
  );
}

const PEOPLE = [
  ["manager", "manager", "مدير الفرع"],
  ["courier", "linkCourier", "مندوب الربط"],
] as const;
const PeoplePanel = ({ errors }: { errors: Record<string, string> }) => (
  <Panel>
    <PanelTitle>أول موظفيه</PanelTitle>
    <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
      {PEOPLE.map(([field, part, label]) => (
        <div key={field} className="contents">
          <TextField
            label={`${label} (اختياري)`}
            name={`${field}Name`}
            error={errors[`${part}.fullName`]}
          />
          <TextField
            label={`رقم ${label}`}
            name={`${field}Phone`}
            dir="ltr"
            inputMode="tel"
            error={errors[`${part}.phone`]}
          />
        </div>
      ))}
      <p className="text-sm text-muted sm:col-span-2">
        تظهر كلمة سر كل منهم بعد الحفظ. ومندوب الربط يحمل المسارات التي يحملها مندوبنا.
      </p>
    </div>
  </Panel>
);

function Needs({
  typed,
  hasRoutes,
  hasAreas,
}: {
  typed: Record<string, string>;
  hasRoutes: boolean;
  hasAreas: boolean;
}) {
  const done: Partial<Record<BranchNeed, boolean>> = {
    manager: personOf(typed, "manager") !== null,
    courier: personOf(typed, "courier") !== null,
    routes: hasRoutes,
    areas: hasAreas || newAreasOf(typed).length > 0,
    phone: Boolean(typed.phone?.trim()),
    emergency: Boolean(typed.emergencyPhone?.trim()),
  };
  return (
    <Panel className="bg-sand! xl:sticky xl:top-5">
      <PanelTitle>قبل أن يبدأ الفرع</PanelTitle>
      <p className="px-5 text-sm text-muted">تُكمل الناقص الآن أو من صفحة الفرع بعد الحفظ.</p>
      <NeedList
        needs={SHOWN}
        isDone={(need) => done[need] ?? false}
        detailOf={(need) =>
          AFTER.includes(need) ? `بعد الحفظ. ${BRANCH_NEEDS[need].why}` : undefined
        }
      />
    </Panel>
  );
}

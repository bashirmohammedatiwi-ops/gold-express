"use client";

import {
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  type Governorate,
  GUARDED_POWERS,
  type HiredJob,
  inOrderWords,
  JOBS,
  needsFreshCode,
  OPTIONAL_POWERS,
  type OptionalPower,
  POWER_LABELS,
  type Team,
  type TeamAdded,
  type TeamMember,
  workSentences,
} from "@dahab/shared";
import { useState } from "react";
import { GOVERNORATE_LIST } from "@/components/choices";
import { RadioCards } from "@/components/radio-cards";
import {
  AmountField,
  CheckGroup,
  CheckLine,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  More,
  Notice,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { useCan } from "../queries";

const POWERS = OPTIONAL_POWERS.map((power): [OptionalPower, string] => [
  power,
  inOrderWords(POWER_LABELS[power]),
]);

/** عمل الموظف كما يُرسل، ويُحسب منه هل يلزم رمز */
function useWork(member: TeamMember | undefined, team: Team) {
  const first = member?.job === "owner" ? undefined : member?.job;
  const [job, setJob] = useState<HiredJob | undefined>(first);
  const [powers, setPowers] = useState<readonly OptionalPower[]>(member?.powers ?? []);
  const [storeIds, setStoreIds] = useState<readonly string[]>(
    (member && !member.allStores ? member.stores : team.stores).map(({ id }) => String(id)),
  );
  const [onlyOwn, setOnlyOwn] = useState(member?.onlyOwn ?? false);
  const [governorates, setGovernorates] = useState<readonly Governorate[]>(
    member?.governorates ?? [],
  );
  return {
    ...{ job, powers, storeIds, onlyOwn, setPowers, setStoreIds, setOnlyOwn },
    ...{ governorates, setGovernorates },
    /** العمل الجديد يعيد صلاحياته إلى أصله، فلا يبقى مفتوحاً ما فُتح لعمل آخر */
    pickJob: (next: HiredJob) => {
      setJob(next);
      setPowers(JOBS[next].optional);
    },
  };
}

/**
 * يضيف موظفاً أو يغيّر عمله. العمل الجاهز يكفي أغلب المتاجر، والصلاحيات مطوية تحته.
 * ما يفتح المال أو يرفع حد التخفيض يحتاج رمزاً جديداً من هاتف صاحب الحساب.
 */
export function MemberDialog({
  team,
  member,
  onAdded,
  onClose,
}: {
  team: Team;
  /** بلا شيء: موظف جديد */
  member?: TeamMember;
  onAdded: (added: TeamAdded, who: { name: string; phone: string }) => void;
  onClose: () => void;
}) {
  const isOwner = useCan("account.own");
  const work = useWork(member, team);
  const { job, powers, storeIds, onlyOwn } = work;
  const code = useOwnerCode();
  const save = useSave((body: object) =>
    member
      ? send<TeamAdded | { ok: true }>(`/team/${member.id}`, body, "PUT")
      : send<TeamAdded>("/team", body),
  );
  const errors = fieldErrors(save.error);
  const seesAll = powers.includes("money.use") || job === "accountant";
  /** المال وإدارة الفريق للحساب كله، فلا يأخذهما من يعمل في محافظات بعينها */
  const isWhole = powers.some((power) => GUARDED_POWERS.includes(power));
  return (
    <Dialog title={member ? `عمل ${member.fullName}` : "موظف جديد"} wide onClose={onClose}>
      <form
        className="grid items-start gap-5"
        onSubmit={(event) => {
          const fields = formObject(event);
          const limits = {
            discountPerShipment: Number(fields.discountPerShipment || DISCOUNT_PER_SHIPMENT),
            discountPerDay: Number(fields.discountPerDay || DISCOUNT_PER_DAY),
          };
          const { phone = "", fullName = "" } = fields;
          const body = {
            ...{ fullName, job, onlyOwn, ...(member ? {} : { phone }) },
            storeIds: seesAll ? [] : storeIds.map(Number),
            // مدير المتجر يعطي العمل كما هو، ولا يفتح فيه شيئاً
            ...(isOwner && {
              ...{ powers, ...limits },
              governorates: isWhole ? [] : work.governorates,
            }),
            ...(fields.code && { code: fields.code }),
          };
          const isGuarded = isOwner && needsFreshCode(member ?? null, { powers, ...limits });
          if (isGuarded && !code.data) return code.mutate();
          save.mutate(body, {
            onSuccess: (added) => {
              if ("id" in added) onAdded(added, { name: fullName, phone });
              else onClose();
            },
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="اسمه"
            name="fullName"
            defaultValue={member?.fullName}
            required
            minLength={2}
            error={errors.fullName}
          />
          {!member && (
            <TextField
              label="رقم هاتفه، يدخل به"
              name="phone"
              type="tel"
              dir="ltr"
              placeholder="0770 123 4567"
              required
              error={errors.phone}
            />
          )}
        </div>
        <RadioCards
          title="ما عمله؟"
          name="job"
          options={team.jobs.map((value) => ({
            value,
            label: JOBS[value].label,
            about: inOrderWords(
              workSentences({ job: value, powers: JOBS[value].optional }).canText,
            ),
          }))}
          chosen={job}
          onChoose={work.pickJob}
          error={errors.job}
        />
        {team.stores.length > 1 && !seesAll && (
          <CheckGroup
            title="في أي متجر؟"
            options={team.stores.map(({ id, name }) => [String(id), name])}
            chosen={storeIds}
            onChange={work.setStoreIds}
            error={errors.storeIds}
          />
        )}
        {isOwner && job && (
          <More label="صلاحيات أخرى">
            <CheckGroup
              title="ما تفتحه له"
              options={POWERS}
              chosen={powers}
              onChange={work.setPowers}
              error={errors.powers}
            />
            <CheckLine checked={onlyOwn} onChange={work.setOnlyOwn}>
              يرى طلباته هو فقط، لا طلبات زملائه
            </CheckLine>
            {!isWhole && (
              <CheckGroup
                title="محافظات بعينها (بلا اختيار: كلها)"
                options={GOVERNORATE_LIST}
                chosen={work.governorates}
                onChange={work.setGovernorates}
                error={errors.governorates}
              />
            )}
            {powers.includes("amount.approve") && (
              <div className="grid gap-4 sm:grid-cols-2">
                <AmountField
                  label="أكثر ما يخفّضه في الطلب الواحد (د.ع)"
                  name="discountPerShipment"
                  min={0}
                  defaultValue={member?.discountPerShipment ?? DISCOUNT_PER_SHIPMENT}
                  error={errors.discountPerShipment}
                />
                <AmountField
                  label="وفي اليوم كله (د.ع)"
                  name="discountPerDay"
                  min={0}
                  defaultValue={member?.discountPerDay ?? DISCOUNT_PER_DAY}
                  error={errors.discountPerDay}
                />
              </div>
            )}
          </More>
        )}
        {code.data && (
          <>
            <Notice tone="warn">تفتح له ما يمس المال، فنتأكد أنك أنت.</Notice>
            <OwnerCodeField sent={code.data} error={errors.code} />
          </>
        )}
        <FormError error={code.error} />
        <FormActions
          save={{ error: save.error, isPending: save.isPending || code.isPending }}
          label={member ? "احفظ" : "أضفه"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

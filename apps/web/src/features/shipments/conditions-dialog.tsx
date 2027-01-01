"use client";

import {
  can,
  counted,
  ENTRY_SOURCE_LABELS,
  type FilterValues,
  GOVERNORATES,
  MONEY_PLACES,
  OUTCOMES,
  STATUS_LABELS,
  UNPAID_DUES,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import {
  AmountField,
  Button,
  CheckLine,
  Dialog,
  DialogEnd,
  SelectField,
  TextField,
} from "@/components/ui";
import { branchesQuery, reasonsQuery, useMe } from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";
import { reasonChoices } from "../reasons/reason-text";
import { useDirectoryScope, useFilterCouriers } from "./list-filters";
import { Period } from "./period-field";

export interface PartProps {
  filters: FilterValues;
  onChange: (values: FilterValues) => void;
}

/** كل الشروط مجموعة كما يسأل عنها الموظف. الاختيار يعمل فوراً، فتُرى القائمة خلفه */
export function ConditionsDialog({
  filters,
  onChange,
  onClose,
}: PartProps & { onClose: () => void }) {
  // العنوان يتأخر عن الضغطة، فيُجمع ما اختير هنا ولا يضيع شرط سبق غيره بلحظة
  const [picked, setPicked] = useState<FilterValues>({});
  const part: PartProps = {
    filters: { ...filters, ...picked },
    onChange: (values) => {
      const all = { ...picked, ...values };
      setPicked(all);
      onChange(all);
    },
  };
  return (
    <Dialog wide title="أي شحنات؟" onClose={onClose}>
      <div className="grid gap-6">
        <Group title="أين هي">
          <Places {...part} />
        </Group>
        <Group title="متى">
          <Times {...part} />
        </Group>
        <Group title="المال">
          <Money {...part} />
        </Group>
        <Group title="ما بها">
          <Troubles {...part} />
        </Group>
        <DialogEnd>
          <Button size="main" onClick={onClose}>
            اعرضها
          </Button>
        </DialogEnd>
      </div>
    </Dialog>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="grid gap-4 sm:grid-cols-2">
    <legend className="mb-2 font-display text-lg font-bold">{title}</legend>
    {children}
  </fieldset>
);

/** قائمة خيارها الأول «أي شيء»: لا شرط */
function Choice({
  label,
  name,
  any,
  filters,
  onChange,
  children,
}: PartProps & { label: string; name: keyof FilterValues; any: string; children: ReactNode }) {
  return (
    <SelectField
      label={label}
      value={filters[name] ?? ""}
      onChange={(event) => onChange({ [name]: event.target.value })}
    >
      <option value="">{any}</option>
      {children}
    </SelectField>
  );
}

function Flag({
  name,
  filters,
  onChange,
  children,
}: PartProps & { name: keyof FilterValues; children: ReactNode }) {
  return (
    <CheckLine
      checked={filters[name] === "true"}
      onChange={(on) => onChange({ [name]: on ? "true" : "" })}
    >
      {children}
    </CheckLine>
  );
}

function Places(part: PartProps) {
  const me = useMe();
  const allowed = can(me, "branches.read");
  const scope = useDirectoryScope();
  const multi =
    allowed &&
    me.branchId === null &&
    me.scope !== "branch" &&
    (me.scope !== "region" || me.regionId !== null);
  const branches = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, scope],
    enabled: multi,
    retry: false,
  });
  const mine =
    multi && branches.isSuccess
      ? branches.data.filter((row) => me.scope !== "region" || row.regionId === me.regionId)
      : [];
  // دليل الوجهات عام، أما عهدة المندوب فلا نطلبها لفرع لم يرد ضمن نطاق العمل.
  const all = useQuery(branchNamesQuery).data ?? [];
  const requested = part.filters.atBranchId;
  const branchId =
    me.branchId !== null
      ? !requested || requested === String(me.branchId)
        ? me.branchId
        : null
      : (mine.find((row) => String(row.id) === requested)?.id ?? null);
  const couriers = useFilterCouriers(branchId);
  const missing = requested && branchId === null && allowed && (!multi || branches.isSuccess);
  return (
    <>
      <Choice {...part} label="الحالة" name="status" any="أي حالة">
        <LabelOptions labels={STATUS_LABELS} />
      </Choice>
      <Choice {...part} label="الاتجاه" name="direction" any="ذاهبة أو راجعة">
        <option value="forward">ذاهبة إلى الزبون</option>
        <option value="return">راجعة إلى التاجر</option>
      </Choice>
      <Choice {...part} label="ما صارت إليه" name="outcome" any="أي شيء">
        <LabelOptions labels={OUTCOMES} />
      </Choice>
      {multi && branches.isError && (
        <Button variant="secondary" onClick={() => void branches.refetch()}>
          تعذّر جلب الفروع، حاول مجدداً
        </Button>
      )}
      {multi && mine.length > 0 && (
        <Choice
          {...part}
          onChange={(values) => part.onChange({ ...values, courierId: "" })}
          label="موجودة الآن في فرع"
          name="atBranchId"
          any="أي فرع"
        >
          {missing && (
            <option disabled value={requested}>
              فرع خارج قائمة الاختيار
            </option>
          )}
          <NamedOptions items={mine} />
        </Choice>
      )}
      {missing && (
        <Button
          variant="secondary"
          onClick={() => part.onChange({ atBranchId: "", courierId: "" })}
        >
          إلغاء شرط الفرع غير المتاح ومندوبه
        </Button>
      )}
      <Choice {...part} label="خرجت من فرع" name="fromBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="وجهتها فرع" name="toBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="دخلت مخزن فرع، ولو خرجت منه" name="passedBranchId" any="أي فرع">
        <NamedOptions items={all} />
      </Choice>
      <Choice {...part} label="محافظة الزبون" name="governorate" any="أي محافظة">
        <LabelOptions labels={GOVERNORATES} />
      </Choice>
      {allowed && branchId !== null && couriers.isError && (
        <Button variant="secondary" onClick={() => void couriers.refetch()}>
          تعذّر جلب المندوبين، حاول مجدداً
        </Button>
      )}
      {allowed && branchId !== null && couriers.isSuccess && (
        <Choice {...part} label="بعهدة المندوب" name="courierId" any="أي أحد">
          {part.filters.courierId &&
            !couriers.data.some((row) => row.id === part.filters.courierId) && (
              <option value={part.filters.courierId} disabled>
                مندوب غير متاح
              </option>
            )}
          <NamedOptions items={couriers.data.map(({ id, fullName }) => ({ id, name: fullName }))} />
        </Choice>
      )}
    </>
  );
}

function Times(part: PartProps) {
  return (
    <>
      <Period label="أُضيفت" first="createdFrom" last="createdTo" {...part} />
      <Period label="دخلت المخزن" first="storedFrom" last="storedTo" {...part} />
      <Period label="سُلّمت" first="deliveredFrom" last="deliveredTo" {...part} />
      <Period label="خرجت للتوصيل" first="outFrom" last="outTo" {...part} />
      <Period label="آخر حركتها" first="movedFrom" last="movedTo" {...part} />
      <Choice {...part} label="مؤجلة إلى" name="postponed" any="مؤجلة أو لا">
        <option value="past">موعد فات</option>
        <option value="today">اليوم</option>
        <option value="later">ما بعد اليوم</option>
      </Choice>
      <Choice {...part} label="بلا حركة منذ" name="idleDays" any="تحركت أو لا">
        {withCurrent(["1", "2", "3", "5", "7", "14", "30"], part.filters.idleDays).map((days) => (
          <option key={days} value={days}>
            {counted(Number(days), "day")} فأكثر
          </option>
        ))}
      </Choice>
      <Choice {...part} label="واقفة في المخزن منذ" name="idleHours" any="أي مدة">
        {withCurrent(["3", "6", "12", "24", "36", "48", "72"], part.filters.idleHours).map(
          (hours) => (
            <option key={hours} value={hours}>
              أكثر من {counted(Number(hours), "hour", "object")}
            </option>
          ),
        )}
      </Choice>
      <Choice {...part} label="مع المندوب منذ" name="withCourierHours" any="معه أو لا">
        {withCurrent(["24", "48", "72", "120", "168"], part.filters.withCourierHours).map(
          (hours) => (
            <option key={hours} value={hours}>
              أكثر من {counted(Number(hours), "hour", "object")}
            </option>
          ),
        )}
      </Choice>
      <Flag {...part} name="late">
        متأخرة: لم تتحرك منذ يوم
      </Flag>
    </>
  );
}

/** قيمة جاءت من جملة أو رابط وليست بين الخيارات تُعرض معها، فلا يظهر الشرط فارغاً */
const withCurrent = (options: string[], current: string | undefined): string[] =>
  current && !options.includes(current) ? [...options, current] : options;

const DOCUMENTS = [
  ["payoutId", "دفعة التاجر رقم"],
  ["closingId", "استلام نقد المندوب رقم"],
  ["tripId", "الرحلة رقم"],
] as const;

function Money(part: PartProps) {
  const { filters, onChange } = part;
  return (
    <>
      <Choice {...part} label="أين مالها" name="money" any="أي مكان">
        <optgroup label="النقد الآن">
          <LabelOptions labels={MONEY_PLACES} />
        </optgroup>
        <optgroup label="حق التاجر">
          <LabelOptions labels={UNPAID_DUES} />
        </optgroup>
      </Choice>
      {DOCUMENTS.map(([name, label]) => (
        <TextField
          key={name}
          label={label}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={1}
          defaultValue={filters[name]}
          onBlur={(event) => onChange({ [name]: event.target.value })}
        />
      ))}
      <AmountField
        label="المبلغ من"
        required={false}
        min={0}
        defaultValue={filters.minAmount}
        onBlur={(event) => onChange({ minAmount: event.target.value })}
      />
      <AmountField
        label="إلى"
        required={false}
        min={0}
        defaultValue={filters.maxAmount}
        onBlur={(event) => onChange({ maxAmount: event.target.value })}
      />
    </>
  );
}

/** من كتب «لا يرد» في البحث اختار معناه، فيظهر هنا سببه. والاختيار هنا أدق منه */
function TroubleReason({ filters, onChange }: PartProps) {
  const all = useQuery(reasonsQuery).data ?? [];
  const meant = all.find((r) => r.isBuiltIn && r.code === filters.reason)?.id;
  return (
    <SelectField
      label="سبب التعثر"
      value={filters.reasonId || meant || ""}
      onChange={(event) => onChange({ reasonId: event.target.value, reason: "" })}
    >
      <option value="">أي سبب أو بلا سبب</option>
      <NamedOptions items={reasonChoices(all)} />
    </SelectField>
  );
}

function Troubles(part: PartProps) {
  return (
    <>
      <TroubleReason {...part} />
      <Choice {...part} label="خرجت إلى الزبون" name="minAttempts" any="أي عدد">
        {withCurrent(["1", "2", "3", "4"], part.filters.minAttempts).map((times) => (
          <option key={times} value={times}>
            {counted(Number(times), "time")} فأكثر
          </option>
        ))}
      </Choice>
      <Flag {...part} name="open">
        لم تنته بعد
      </Flag>
      <Choice {...part} label="من أين دخلت النظام" name="source" any="أي مكان">
        <LabelOptions labels={ENTRY_SOURCE_LABELS} />
      </Choice>
      <Flag {...part} name="mine">
        أدخلتها بيدي
      </Flag>
      <Flag {...part} name="notStored">
        لم تدخل المخزن بعد
      </Flag>
      <Flag {...part} name="unprinted">
        عند تاجرها بلا ملصق
      </Flag>
      <Flag {...part} name="needsArea">
        بلا منطقة
      </Flag>
      <Flag {...part} name="offHours">
        سُلّمت خارج الدوام وتنتظر توضيحاً
      </Flag>
    </>
  );
}

"use client";

import { counted, GOVERNORATES, MOST_AREAS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { PickList } from "@/components/pick-list";
import { Dialog, FilterSelect, FormActions, Notice } from "@/components/ui";
import { areasQuery } from "@/lib/queries";

const NOT_SENT = { error: null, isPending: false };

/** أي المناطق تنتقل إلى فرع لم يبدأ. في النموذج تُختار فقط، وعلى صفحة الفرع تُحفظ من هنا */
export function AreasDialog({
  branchId = null,
  governorate: first,
  chosen: before,
  save = NOT_SENT,
  onChoose,
  onClose,
}: {
  /** null لفرع لم يُحفظ بعد */
  branchId?: number | null;
  governorate: string;
  chosen: ReadonlySet<number>;
  save?: { error: Error | null; isPending: boolean };
  onChoose: (chosen: ReadonlySet<number>) => void;
  onClose: () => void;
}) {
  const areas = useQuery(areasQuery).data ?? [];
  const [governorate, setGovernorate] = useState(first);
  const [chosen, setChosen] = useState(before);
  const isTooMany = chosen.size > MOST_AREAS;
  return (
    <Dialog
      title="مناطق يوصل إليها"
      description="يبقى التوصيل إليها من فرعها الحالي حتى يبدأ هذا الفرع، ثم تنتقل إليه معاً."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          // نافذة داخل نموذج الفرع في React، ولو لم تكن داخله في الصفحة
          event.stopPropagation();
          if (!isTooMany) onChoose(chosen);
        }}
        className="grid gap-4"
      >
        <PickList
          label="المناطق"
          items={areas
            .filter(
              (area) =>
                area.isActive &&
                area.branchId !== branchId &&
                (!governorate || area.governorate === governorate),
            )
            .map(({ id, name, branchName }) => ({ id, name, detail: `عند ${branchName}` }))}
          chosen={chosen}
          onChange={setChosen}
          filter={
            <FilterSelect
              label="المحافظة"
              value={governorate}
              onChange={(event) => setGovernorate(event.target.value)}
            >
              <option value="">كل المحافظات</option>
              <LabelOptions labels={GOVERNORATES} />
            </FilterSelect>
          }
          emptyText="لا مناطق مسجلة في هذه المحافظة."
        />
        {isTooMany && <Notice tone="bad">{MOST_AREAS} منطقة كحد أقصى. ألغِ بعضها.</Notice>}
        <FormActions
          save={save}
          label={chosen.size === 0 ? "بلا مناطق" : `اختر ${counted(chosen.size, "area", "object")}`}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

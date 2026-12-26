"use client";

import { type Opening, usesOldSystem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { branchesQuery, useSave } from "@/lib/queries";

/** يُنقل فرع له عمل على القديم: لم يبدأ على الجديد بعد، أو يعمل بالنظامين */
export function StartDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const branches = (useQuery(branchesQuery).data ?? []).filter((one) => usesOldSystem(one.stage));
  const save = useSave((branchId: number) =>
    api<Opening>("/openings", { method: "POST", body: { branchId } }),
  );
  return (
    <Dialog
      title="بدء نقل فرع"
      description="لا يدخل شيء في الدفتر قبل موافقتك آخر الليلة"
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate(Number(formObject(event).branchId), {
            onSuccess: ({ id }) => router.push(`/openings/${id}`),
          })
        }
        className="grid gap-4"
      >
        <SelectField
          key={branches.length}
          label="الفرع"
          name="branchId"
          required
          defaultValue=""
          error={fieldErrors(save.error).branchId}
          hint="تظهر الفروع التي ما زالت تعمل على النظام القديم. ما يعمل على الجديد وحده لا يُنقل."
        >
          <ChooseOption />
          <NamedOptions items={branches} />
        </SelectField>
        <FormActions save={save} label="ابدأ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

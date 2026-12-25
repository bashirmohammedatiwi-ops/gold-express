import { SelectField, TextArea } from "@/components/ui";

/** تغيير المنطقة يغير الأجرة، فيُكتب سببه ومن أخطأ */
export function AreaChangeFields({ errors }: { errors: Record<string, string> }) {
  return (
    <fieldset className="grid gap-4 rounded-control bg-sand p-4 sm:col-span-2 sm:grid-cols-2">
      <legend className="sr-only">سبب تغيير المنطقة</legend>
      <div className="sm:col-span-2">
        <TextArea
          label="لماذا تغيرت المنطقة"
          name="areaReason"
          required
          hint="تُحسب الأجرة من جديد بأسعار يوم إنشاء الشحنة"
          error={errors["areaChange.reason"] ?? errors.areaChange}
        />
      </div>
      <SelectField
        label="الخطأ من"
        name="ourMistake"
        hint="إذا كان منا لا يدفع التاجر أكثر من الأجرة الأولى"
      >
        <option value="false">العنوان كما وصلنا</option>
        <option value="true">خطأ منا</option>
      </SelectField>
      <SelectField
        label="موافقة التاجر"
        name="merchantAgreed"
        hint="لازمة إذا صارت الأجرة أكبر من مبلغ الشحنة"
        error={errors["areaChange.merchantAgreed"]}
      >
        <option value="false">لم نسأله</option>
        <option value="true">وافق</option>
      </SelectField>
    </fieldset>
  );
}

export const areaChangeOf = (fields: Record<string, string>) => ({
  reason: fields.areaReason,
  ourMistake: fields.ourMistake === "true",
  merchantAgreed: fields.merchantAgreed === "true",
});

"use client";

import { useQuery } from "@tanstack/react-query";
import { Button, FormError, fieldErrors, Panel, PanelTitle, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { urgentWordsQuery } from "@/lib/work-queries";

/** كلمة في كل سطر أو بينها فاصلة */
const wordsOf = (written: string) => [
  ...new Set(
    written
      .split(/[\n،,]/)
      .map((word) => word.trim())
      .filter(Boolean),
  ),
];

/** إذا كُتبت إحداها في تذكرة دعم وصلت المدير خلال خمس دقائق */
export function UrgentWordsPanel() {
  const { data } = useQuery(urgentWordsQuery);
  const save = useSave((written: string) =>
    api("/urgent-words", { method: "PUT", body: { words: wordsOf(written) } }),
  );
  if (!data) return null;
  const words = data.words.join("، ");
  return (
    <Panel>
      <PanelTitle>كلمات الطوارئ</PanelTitle>
      <form
        key={words}
        className="grid gap-4 p-5"
        onSubmit={(event) => save.mutate(formObject(event).words ?? "")}
      >
        <TextArea
          label="الكلمات، وبينها فاصلة"
          hint="التذكرة التي فيها إحداها تصل المدير فوراً"
          name="words"
          defaultValue={words}
          error={fieldErrors(save.error).words}
        />
        <FormError error={save.error} />
        <Button type="submit" variant="secondary" busy={save.isPending}>
          احفظ الكلمات
        </Button>
      </form>
    </Panel>
  );
}

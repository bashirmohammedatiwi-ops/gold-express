"use client";

import { PHOTO_TYPES } from "@dahab/shared";
import { useState } from "react";
import { FilePick } from "@/components/file-pick";
import { Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** وقّع التاجر في الفرع: رقم الورقة وصورتها، ولا يُحفظ واحد منهما بلا الآخر */
export function PaperDialog({
  path,
  title,
  description,
  onClose,
}: {
  /** ما وقّع عليه: كشفه، أو طلب ينتظر موافقته */
  path: string;
  title: string;
  description: string;
  onClose: () => void;
}) {
  const [photo, setPhoto] = useState<{ file: File; shownAs: string }>();
  const save = useSave((paper: string | undefined) =>
    api(`${path}/paper?${new URLSearchParams({ paper: paper ?? "" })}`, {
      method: "POST",
      body: photo?.file,
    }),
  );
  const errors = fieldErrors(save.error);
  const pick = async (file: File) => {
    save.reset();
    setPhoto({ file, shownAs: await readAsAddress(file) });
  };
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event).paper, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField label="رقم الورقة" name="paper" required error={errors.paper} />
        <div className="grid justify-items-start gap-2">
          <FilePick
            label={photo ? "صورة غيرها" : "اختر صورة الورقة"}
            name="صورة الورقة"
            accept={PHOTO_TYPES.join()}
            onPick={pick}
          />
          {photo && (
            // biome-ignore lint/performance/noImgElement: ملف من الجهاز لم يُرفع بعد
            <img
              src={photo.shownAs}
              alt="الورقة التي اخترتها"
              className="h-60 w-full rounded-control bg-sand object-contain"
            />
          )}
          {errors.photo && <p className="text-xs text-bad">{errors.photo}</p>}
        </div>
        <FormActions save={save} label="احفظ الورقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

const readAsAddress = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

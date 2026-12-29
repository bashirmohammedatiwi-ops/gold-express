"use client";

import { counted, MOST_AREAS, ZONE_NAMES, zoneOf } from "@dahab/shared";
import { X } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, FormActions, Notice, StickyBar } from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** ما حُدد من المناطق يصير مركزاً أو أطرافاً مرة واحدة، فوق آخر الشاشة ما دام شيء محدداً */
export function ZoneBar({ ids, onClear }: { ids: readonly number[]; onClear: () => void }) {
  const [toCenter, setToCenter] = useState<boolean>();
  if (ids.length === 0) return null;
  const isTooMany = ids.length > MOST_AREAS;
  return (
    <>
      <StickyBar
        stick="sticky bottom-3 max-lg:bottom-18"
        className="on-blue z-20 m-3 flex flex-wrap items-center gap-2.5 rounded-panel bg-hero p-3 ps-5"
      >
        <p role="status" className="me-auto font-bold">
          حددت {counted(ids.length, "area", "object")}
          {isTooMany && (
            <span className="block text-xs font-normal">
              {MOST_AREAS} كحد أقصى في المرة. ألغِ بعضها
            </span>
          )}
        </p>
        <Button disabled={isTooMany} onClick={() => setToCenter(true)}>
          اجعلها المركز
        </Button>
        <Button disabled={isTooMany} onClick={() => setToCenter(false)}>
          اجعلها الأطراف
        </Button>
        <Button variant="quiet" aria-label="ألغِ تحديدها كلها" onClick={onClear} className="px-3!">
          <X aria-hidden className="size-5" />
        </Button>
      </StickyBar>
      {toCenter !== undefined && (
        <ZoneDialog
          ids={ids}
          isCenter={toCenter}
          onDone={onClear}
          onClose={() => setToCenter(undefined)}
        />
      )}
    </>
  );
}

function ZoneDialog({
  ids,
  isCenter,
  onDone,
  onClose,
}: {
  ids: readonly number[];
  isCenter: boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const save = useSave(() => api("/areas/zones", { method: "PUT", body: { ids, isCenter } }));
  const title = `${counted(ids.length, "area")}: ${ZONE_NAMES[zoneOf(isCenter)]}`;
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onDone });
        }}
        className="grid gap-4"
      >
        <Notice tone="neutral">
          كل شحنة جديدة إليها تأخذ أجرة {isCenter ? "المركز" : "الأطراف"}. ما سُجل قبل الآن لا يتغير.
        </Notice>
        <FormActions
          save={save}
          label={isCenter ? "اجعلها المركز" : "اجعلها الأطراف"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

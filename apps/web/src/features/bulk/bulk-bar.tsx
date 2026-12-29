"use client";

import { BULK_ACTIONS, type BulkAction, can, counted, MOST_BULK, onlyReads } from "@dahab/shared";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button, Menu, MenuButton, StickyBar } from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { useMe } from "@/lib/queries";

const BulkDialog = dynamic(() => import("./bulk-dialog").then((module) => module.BulkDialog), {
  loading: () => <p role="status">جارٍ فتح المعاينة…</p>,
});

const IN_MENU: readonly BulkAction[] = ["confirm_return", "resend", "cancel"];

/** ما يُفعل بكل المحدد، فوق آخر الشاشة ما دام شيء محدداً */
export function BulkBar({
  numbers,
  onChanged,
  onClear,
  disabled = false,
}: {
  numbers: readonly string[];
  /** ما تغير يخرج من التحديد */
  onChanged: (numbers: string[]) => void;
  disabled?: boolean;
  onClear: () => void;
}) {
  const me = useMe();
  const [doing, setDoing] = useState<{ action: BulkAction; numbers: readonly string[] }>();
  const may = (action: BulkAction) => !onlyReads(me) && can(me, BULK_ACTIONS[action].permission);
  const more = IN_MENU.filter(may);
  const isTooMany = numbers.length > MOST_BULK;
  const start = (action: BulkAction) => {
    if (!disabled && !isTooMany && may(action)) setDoing({ action, numbers: [...numbers] });
  };
  return (
    <>
      {numbers.length > 0 && (
        <StickyBar
          stick="sticky bottom-3 max-lg:bottom-18"
          className="on-blue z-20 flex flex-wrap items-center gap-2.5 rounded-panel bg-hero p-3 ps-5"
        >
          <p role="status" className="me-auto font-bold">
            حددت {counted(numbers.length, "shipment", "object")}
            {isTooMany && (
              <span className="block text-xs font-normal">
                {MOST_BULK} كحد أقصى في المرة. ألغِ بعضها
              </span>
            )}
          </p>
          {disabled && <span className="text-sm">انتظر تحديث القائمة قبل المتابعة</span>}
          {!disabled && !isTooMany && (
            <>
              {may("assign") && (
                <Button onClick={() => start("assign")}>{BULK_ACTIONS.assign.label}</Button>
              )}
              <LabelsLink variant="secondary" numbers={numbers}>
                الملصقات
              </LabelsLink>
              {more.length > 0 && (
                <Menu
                  label="المزيد"
                  className="inline-flex h-11 items-center gap-2 rounded-control bg-white/15 px-4 font-bold hover:bg-white/25"
                >
                  {more.map((action) => (
                    <MenuButton key={action} onPick={() => start(action)}>
                      {BULK_ACTIONS[action].label}
                    </MenuButton>
                  ))}
                </Menu>
              )}
            </>
          )}
          <Button variant="quiet" aria-label="ألغِ تحديدها كلها" onClick={onClear} className="px-3!">
            <X aria-hidden className="size-5" />
          </Button>
        </StickyBar>
      )}
      {doing && may(doing.action) && (
        <BulkDialog
          disabled={disabled}
          currentNumbers={numbers}
          {...doing}
          onDone={onChanged}
          onClose={() => setDoing(undefined)}
        />
      )}
    </>
  );
}

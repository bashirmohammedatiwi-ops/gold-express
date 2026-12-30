"use client";

import { BULK_ACTIONS, type BulkAction, can, counted, MOST_BULK, onlyReads } from "@dahab/shared";
import { UserRoundCheck, X } from "lucide-react";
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
  const canAssign = may("assign");
  const canAct = canAssign || more.length > 0;
  const isTooMany = numbers.length > MOST_BULK;
  const start = (action: BulkAction) => {
    if (!disabled && !isTooMany && may(action)) setDoing({ action, numbers: [...numbers] });
  };
  return (
    <>
      {numbers.length > 0 && (
        <StickyBar
          stick="sticky bottom-3 max-lg:bottom-18"
          className="on-blue z-20 rounded-panel bg-hero p-2 shadow-lg sm:p-3 sm:ps-5"
        >
          <fieldset
            aria-label="إجراءات الشحنات المحددة"
            className="flex min-w-0 flex-wrap items-center gap-2"
          >
            <div className="flex min-w-0 flex-1 basis-full items-center gap-1.5 sm:basis-96 sm:gap-3">
              <p
                role="status"
                aria-atomic="true"
                className="min-w-0 flex-1 ps-1 font-bold tabular-nums wrap-anywhere"
              >
                <span className="max-sm:sr-only">
                  حددت {counted(numbers.length, "shipment", "object")}
                </span>
                <span aria-hidden className="block text-center text-sm leading-5 sm:hidden">
                  المحدد
                  <bdi className="block font-bold">{numbers.length}</bdi>
                </span>
                {isTooMany ? (
                  <span className="block text-xs font-normal">
                    {MOST_BULK} كحد أقصى في المرة. ألغِ بعضها
                  </span>
                ) : (
                  disabled && (
                    <span className="block text-xs font-normal">
                      انتظر تحديث القائمة قبل المتابعة
                    </span>
                  )
                )}
              </p>
              {!disabled && !isTooMany && (
                <LabelsLink variant={canAct ? "secondary" : "primary"} numbers={numbers}>
                  الملصقات
                </LabelsLink>
              )}
              <Button
                variant="quiet"
                aria-label="ألغِ تحديدها كلها"
                title="ألغِ تحديدها كلها"
                onClick={onClear}
                className="size-11 px-0!"
              >
                <X aria-hidden className="size-5" />
              </Button>
            </div>
            {!disabled && !isTooMany && canAct && (
              <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:grow">
                {canAssign && (
                  <Button onClick={() => start("assign")} className="max-sm:px-3">
                    <UserRoundCheck aria-hidden className="size-4.5" />
                    {BULK_ACTIONS.assign.label}
                  </Button>
                )}
                {more.length > 0 && (
                  <Menu
                    label="المزيد"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-white/15 px-3 font-bold hover:bg-white/25"
                  >
                    {more.map((action) => (
                      <MenuButton key={action} onPick={() => start(action)}>
                        {BULK_ACTIONS[action].label}
                      </MenuButton>
                    ))}
                  </Menu>
                )}
              </div>
            )}
          </fieldset>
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

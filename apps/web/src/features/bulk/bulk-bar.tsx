"use client";

import { BULK_ACTIONS, type BulkAction, can, counted, MOST_BULK } from "@dahab/shared";
import { X } from "lucide-react";
import { useState } from "react";
import { Button, Menu, MenuButton, StickyBar } from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { useMe } from "@/lib/queries";
import { BulkDialog } from "./bulk-dialog";

const IN_MENU: readonly BulkAction[] = ["confirm_return", "resend", "cancel"];

/** ما يُفعل بكل المحدد، فوق آخر الشاشة ما دام شيء محدداً */
export function BulkBar({
  numbers,
  onChanged,
  onClear,
}: {
  numbers: readonly string[];
  /** ما تغير يخرج من التحديد */
  onChanged: (numbers: string[]) => void;
  onClear: () => void;
}) {
  const me = useMe();
  const [doing, setDoing] = useState<{ action: BulkAction; numbers: readonly string[] }>();
  const may = (action: BulkAction) => can(me, BULK_ACTIONS[action].permission);
  const more = IN_MENU.filter(may);
  const isTooMany = numbers.length > MOST_BULK;
  const start = (action: BulkAction) => setDoing({ action, numbers });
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
          {!isTooMany && (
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
      {doing && <BulkDialog {...doing} onDone={onChanged} onClose={() => setDoing(undefined)} />}
    </>
  );
}

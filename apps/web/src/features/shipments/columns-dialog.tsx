"use client";

import {
  COLUMN_SETS,
  SHIPMENT_COLUMN_CODES,
  SHIPMENT_COLUMNS,
  type ShipmentColumn,
} from "@dahab/shared";
import { Columns3 } from "lucide-react";
import { useState } from "react";
import { Button, CheckGroup, Dialog, DialogEnd, Strip, Toggle } from "@/components/ui";

const OPTIONS = SHIPMENT_COLUMN_CODES.map((code): [ShipmentColumn, string] => [
  code,
  SHIPMENT_COLUMNS[code],
]);
const isSame = (one: readonly string[], other: readonly string[]) => one.join() === other.join();

/** أعمدة القائمة وملفها المنزّل. فارغة: القائمة الأساسية */
export function ColumnsButton({
  columns,
  onChange,
}: {
  columns: ShipmentColumn[];
  onChange: (columns: readonly ShipmentColumn[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ready = Object.entries(COLUMN_SETS) as [string, readonly ShipmentColumn[]][];
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Columns3 aria-hidden className="size-4.5" />
        الأعمدة
      </Button>
      {open && (
        <Dialog
          wide
          title="ماذا تعرض القائمة؟"
          description="اسم الزبون ورقم الشحنة يبقيان. الملف المنزّل يخرج بالأعمدة نفسها، وبترتيب اختيارك."
          onClose={() => setOpen(false)}
        >
          <div className="grid gap-5">
            <Strip>
              <Toggle pressed={columns.length === 0} onChange={() => onChange([])}>
                الأساسية
              </Toggle>
              {ready.map(([name, codes]) => (
                <Toggle
                  key={name}
                  pressed={isSame(codes, columns)}
                  onChange={() => onChange(codes)}
                >
                  {name}
                </Toggle>
              ))}
            </Strip>
            <CheckGroup
              title="أو اخترها واحداً واحداً"
              options={OPTIONS}
              chosen={columns}
              onChange={onChange}
              error={undefined}
            />
            <DialogEnd>
              <Button size="main" onClick={() => setOpen(false)}>
                اعرضها
              </Button>
            </DialogEnd>
          </div>
        </Dialog>
      )}
    </>
  );
}

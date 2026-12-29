"use client";

import { can, type Shipment } from "@dahab/shared";
import { useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";

/** ملاحظة المكتب على الشحنة، في أي حال لها */
export function InternalNote({ shipment }: { shipment: Shipment }) {
  const me = useMe();
  const [isOpen, setOpen] = useState(false);
  const writes = can(me, "shipments.write") || can(me, "shipments.follow_up");
  const { internalNote } = shipment;
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-3">
        <span className="wrap-anywhere">{internalNote ?? "لا توجد"}</span>
        {writes && (
          <Button variant="quiet" onClick={() => setOpen(true)}>
            {internalNote ? "غيّر الملاحظة" : "اكتب ملاحظة"}
          </Button>
        )}
      </span>
      {isOpen && <NoteDialog shipment={shipment} onClose={() => setOpen(false)} />}
    </>
  );
}

function NoteDialog({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const save = useSave((note: string | undefined) =>
    api(`/shipments/${shipment.number}/note`, { method: "PUT", body: { note } }),
  );
  return (
    <Dialog
      title="ملاحظة داخلية"
      description="لموظفي المكتب وحدهم: لا تُطبع، ولا يراها التاجر ولا المندوب"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextArea
          label="الملاحظة"
          name="note"
          defaultValue={shipment.internalNote ?? ""}
          hint="اتركها فارغة لتحذفها"
          error={fieldErrors(save.error).note}
        />
        <FormActions save={save} label="حفظ الملاحظة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

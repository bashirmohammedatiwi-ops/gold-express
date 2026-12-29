"use client";

import { counted, type Handover, OBJECTION_HOURS } from "@dahab/shared";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { usePickupCourier } from "./pickup-time-field";

type Asked = "courier" | "receiver" | "call_off";

/** كشف مفتوح: يسلّمه المخزن للتاجر في الفرع، أو يرسله مع مندوب، أو يلغيه. والمشرف يؤكد فقط */
export function HandoverActions({ handover }: { handover: Handover }) {
  const me = useMe();
  const [asked, setAsked] = useState<Asked>();
  const { id, kind, status, branchId, courierName } = handover;
  const isOpen = status === "counting" || status === "confirming";
  const stores = worksAt(me, branchId, "shipments.store");
  if (!isOpen || !(stores || worksAt(me, branchId, "couriers.supervise"))) return null;
  const close = () => setAsked(undefined);
  const isReturn = kind === "return";
  return (
    <div className="flex flex-wrap gap-2.5">
      {(!isReturn || handover.courierId !== me.id) && (
        <Button variant="gold" onClick={() => setAsked("receiver")}>
          {isReturn ? "استلمه التاجر بلا تطبيق" : "أكده التاجر بلا تطبيق"}
        </Button>
      )}
      {stores && isReturn && (
        <Button variant="secondary" onClick={() => setAsked("courier")}>
          {courierName ? "غيّر المندوب" : "أرسله مع مندوب"}
        </Button>
      )}
      {stores && (
        <Button variant="secondary" onClick={() => setAsked("call_off")}>
          {isReturn ? "أعده إلى المخزن" : "ألغِ العد"}
        </Button>
      )}
      {asked === "courier" && <CourierDialog handover={handover} onClose={close} />}
      {asked === "receiver" && <ReceiverDialog handover={handover} onClose={close} />}
      {asked === "call_off" && (
        <NoteDialog
          path={`/handovers/${id}/call-off`}
          title={isReturn ? "إعادة الراجع إلى المخزن" : "إلغاء العد"}
          description={
            isReturn
              ? "تعود شحناته إلى قائمة رواجع هذا التاجر"
              : "تبقى الشحنات عند التاجر، ويُعاد العد من أوله"
          }
          label="لماذا؟"
          action={isReturn ? "أعده" : "ألغِ العد"}
          onClose={close}
        />
      )}
    </div>
  );
}

interface DialogProps {
  handover: Handover;
  onClose: () => void;
}

function CourierDialog({ handover: { id, branchId, courierId, count }, onClose }: DialogProps) {
  const save = useSave((body: object) =>
    api(`/handovers/${id}/courier`, { method: "PUT", body: { ...body } }),
  );
  const choice = usePickupCourier(branchId, courierId, fieldErrors(save.error).courierId);
  return (
    <Dialog
      title="من يوصل الراجع؟"
      description={`تصير بعهدته ${counted(count, "shipment")} حتى يؤكد التاجر استلامها`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (choice.courierId && !save.isPending)
            save.mutate({ courierId: choice.courierId }, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        {choice.field}
        <FormActions disabled={!choice.courierId} save={save} label="أعطه له" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function ReceiverDialog({ handover: { id, count, kind }, onClose }: DialogProps) {
  const save = useSave((body: object) =>
    api(`/handovers/${id}/without-app`, { method: "POST", body }),
  );
  return (
    <Dialog
      title="من عدّها من جهة التاجر؟"
      description={
        kind === "return"
          ? `استلم ${counted(count, "shipment", "object")}. يرى صاحب الحساب الاسم في تطبيقه، وله ${OBJECTION_HOURS} ساعة ليعترض`
          : `عدّا معاً ${counted(count, "shipment", "object")}. يبقى الاسم في الكشف، ويراه صاحب الحساب في تطبيقه`
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="اسمه"
          name="receiverName"
          required
          error={fieldErrors(save.error).receiverName}
        />
        <FormActions save={save} label={`أؤكد ${count}`} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

"use client";

import { type BoxCheck, can, type NoteCounts, totalOf } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dialog, FormActions, fieldErrors, Notice, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { boxWitnessQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";
import { CountLines, Difference } from "./difference";
import { Counted, NoteCounter } from "./note-counter";

/** المدير يعدّ صندوق الغائب. لا يُقفل حتى يشهد غيره من حسابه */
export function AbsentBoxDialog({
  branchId,
  owner,
  onClose,
}: {
  branchId: number;
  owner: { id: string; name: string };
  onClose: () => void;
}) {
  const [notes, setNotes] = useState<NoteCounts>({});
  const save = useSave(() =>
    api<BoxCheck>("/absent-boxes", {
      method: "POST",
      body: { ownerId: owner.id, branchId, notes },
    }),
  );
  const { notes: error } = fieldErrors(save.error);
  return (
    <Dialog
      title={`عدّ صندوق ${owner.name}`}
      description="عدّه أمام موظف آخر، ثم يشهد هو من حسابه"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <NoteCounter notes={notes} onChange={setNotes} />
        <Counted total={totalOf(notes)} />
        {error && <Notice tone="bad">{error}</Notice>}
        <FormActions save={save} label="ثبّت العدّ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** ما ينتظر شهادة المستخدم. لا يظهر شيء حين لا ينتظره شيء */
export function BoxesToWitness() {
  const waiting = useQuery(boxWitnessQuery).data ?? [];
  return waiting.map((check) => <ToWitness key={check.id} check={check} />);
}

function ToWitness({ check }: { check: BoxCheck }) {
  const me = useMe();
  const [action, setAction] = useState<"witness" | "take">();
  const mayTake = can(me, "cash.receive") && me.branchId === check.branchId && check.counted > 0;
  return (
    <WorkPanel
      actions={
        <>
          <Button
            size="main"
            variant="gold"
            onClick={() => setAction(mayTake ? "take" : "witness")}
          >
            {mayTake ? "أشهد وأستلم النقد" : "أشهد على العدّ"}
          </Button>
          {mayTake && (
            <Button size="main" variant="secondary" onClick={() => setAction("witness")}>
              أشهد فقط
            </Button>
          )}
        </>
      }
    >
      <b className="text-lg">صندوق {check.ownerName} عُدّ في غيابه وينتظر شهادتك</b>
      <CountLines counts={check.counts} />
      <Difference amount={check.difference} />
      {action && (
        <NoteDialog
          path={`/box-checks/${check.id}/witness`}
          title={`أشهد على صندوق ${check.ownerName}`}
          description={
            action === "take"
              ? "ينتقل النقد إلى صندوقك، ويصير بعهدتك"
              : "يبقى النقد في صندوق صاحبه. الفرق إن وُجد قضية باسمه"
          }
          body={{ takesCash: action === "take" }}
          label="ماذا رأيت، ولماذا غاب صاحبه؟"
          action="أشهد"
          onClose={() => setAction(undefined)}
        />
      )}
    </WorkPanel>
  );
}

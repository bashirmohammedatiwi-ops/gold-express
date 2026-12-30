"use client";

import { type BoxCheck, type CountInput, can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, Dialog, fieldErrors, Notice, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { boxWitnessQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";
import { CountLines, Difference } from "./difference";
import { CountActions, useCount } from "./note-counter";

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
  const { id: expectedUserId } = useMe();
  const save = useSave((input: CountInput) =>
    api<BoxCheck>("/absent-boxes", {
      expectedUserId,
      method: "POST",
      body: { ownerId: owner.id, branchId, ...input },
    }),
  );
  const { input, fields } = useCount(save.error);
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
          if (input) save.mutate(input, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        {fields}
        {error && <Notice tone="bad">{error}</Notice>}
        <CountActions save={save} invalid={!input} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** ما ينتظر شهادة المستخدم. لا يظهر شيء حين لا ينتظره شيء */
export function BoxesToWitness() {
  const me = useMe();
  // المدقق يفتح الصفحة ولا يشهد، والسيرفر يردّ سؤاله
  const mayWitness = (["cash.receive", "cash.approve", "couriers.witness"] as const).some(
    (permission) => can(me, permission),
  );
  const reader = useMoneyReader();
  const query = useQuery({ ...boxWitnessQuery(reader), enabled: mayWitness && !!reader.scope });
  const waiting = mayWitness && query.isSuccess ? query.data : [];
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
          expectedUserId={me.id}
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

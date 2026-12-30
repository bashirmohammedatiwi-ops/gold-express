"use client";

import { TRANSFER_WITNESSES, type TransferDetail } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { Button, FormError, fieldErrors, TextField, Toggle, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { useMe, useSave } from "@/lib/queries";

/** بعد العدّ: ختم الكيس، ومن يحمله، ومن يشهد. الشاهدان يؤكدان من حسابيهما قبل أن يخرج */
export function ParcelForm({
  transfer: { id, carriers, candidates },
  onRecount,
  children,
}: {
  transfer: TransferDetail;
  onRecount: () => void;
  children: ReactNode;
}) {
  const [seal, setSeal] = useState("");
  const [carrierId, setCarrierId] = useState("");
  const [witnessIds, setWitnessIds] = useState<string[]>([]);
  const expectedUserId = useMe().id;
  const save = useSave(() =>
    api(`/cash-transfers/${id}/parcel`, {
      expectedUserId,
      method: "POST",
      body: { seal, carrierId, witnessIds },
    }),
  );
  const errors = fieldErrors(save.error);
  const isReady =
    seal.trim() !== "" && carrierId !== "" && witnessIds.length === TRANSFER_WITNESSES;
  // الشاهد الثالث يحل محل الأقدم، فلا يلزم إلغاء اختيار أولاً
  const pickWitness = (person: string) =>
    setWitnessIds((chosen) =>
      chosen.includes(person)
        ? chosen.filter((other) => other !== person)
        : [...chosen, person].slice(-TRANSFER_WITNESSES),
    );
  return (
    <WorkPanel
      actions={
        <>
          <Button
            size="main"
            variant="gold"
            disabled={!isReady}
            busy={save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            خُتم الكيس، اطلب الشهادة
          </Button>
          <Button size="main" variant="secondary" onClick={onRecount}>
            عدّ مرة ثانية
          </Button>
        </>
      }
    >
      {children}
      <div className="max-w-60">
        <TextField
          label="رقم ختم الكيس"
          value={seal}
          onChange={(event) => setSeal(event.target.value)}
          dir="ltr"
          autoComplete="off"
          error={errors.seal}
        />
      </div>
      <People
        label="من يحمله؟"
        people={carriers}
        chosen={[carrierId]}
        onPick={setCarrierId}
        note={errors.carrierId ?? (carriers.length === 0 ? "لا يوجد مندوب أو سائق في الفرع" : "")}
      />
      <People
        label="شاهدان على العدّ والختم"
        people={candidates}
        chosen={witnessIds}
        onPick={pickWitness}
        note={errors.witnessIds ?? "كل واحد يؤكد من حسابه"}
      />
      <FormError error={save.error} />
    </WorkPanel>
  );
}

function People({
  label,
  people,
  chosen,
  onPick,
  note,
}: {
  label: string;
  people: { id: string; name: string }[];
  chosen: string[];
  onPick: (id: string) => void;
  note: string;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2.5">
        {people.map(({ id, name }) => (
          <Toggle key={id} pressed={chosen.includes(id)} onChange={() => onPick(id)}>
            {name}
          </Toggle>
        ))}
      </div>
      {note && <p className="mt-1.5 text-xs text-muted">{note}</p>}
    </fieldset>
  );
}

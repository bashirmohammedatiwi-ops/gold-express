"use client";

import type { Reason, ReasonKind } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { reasonsQuery } from "@/lib/queries";

/** السبب ثم تفصيله إن كان له. يُرسل الأدق منهما ومعه معناه. وسبب التأجيل لا يلزم */
export function ReasonFields({ kind, error }: { kind: ReasonKind; error?: string | undefined }) {
  const all = (useQuery(reasonsQuery).data ?? []).filter((r) => r.kind === kind && r.isActive);
  const [mainId, setMainId] = useState("");
  const [detailId, setDetailId] = useState("");
  const main = all.find((r) => String(r.id) === mainId);
  const mains = all.filter((r) => r.parentId === null);
  const details = main ? all.filter((r) => r.parentId === main.id) : [];
  const isNeeded = kind === "failure";
  if (!isNeeded && mains.length === 0) return null;
  return (
    <>
      <SelectField
        label={isNeeded ? "سبب عدم التسليم" : "سبب التأجيل (اختياري)"}
        value={mainId}
        required={isNeeded}
        onChange={(event) => {
          setMainId(event.target.value);
          setDetailId("");
        }}
        error={error}
      >
        {isNeeded ? <ChooseOption /> : <option value="">بلا سبب</option>}
        <Options of={mains} />
      </SelectField>
      {details.length > 0 && (
        <SelectField
          label="تفصيله (اختياري)"
          value={detailId}
          onChange={(event) => setDetailId(event.target.value)}
        >
          <option value="">بلا تفصيل</option>
          <Options of={details} />
        </SelectField>
      )}
      {main && <input type="hidden" name="reasonId" value={detailId || mainId} />}
      {main?.code && <input type="hidden" name="reason" value={main.code} />}
    </>
  );
}

const Options = ({ of }: { of: readonly Reason[] }) =>
  of.map(({ id, label }) => (
    <option key={id} value={id}>
      {label}
    </option>
  ));

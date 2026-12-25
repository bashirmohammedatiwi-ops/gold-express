"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, Panel, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { earlyPayLimitQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";

/** سقف الشركة كلها. قبل تحديده لا يُطلب الدفع عند التسليم لأي تاجر */
export function LimitPanel() {
  const decides = can(useMe(), "early_pay.decide");
  const limit = useQuery({ ...earlyPayLimitQuery, enabled: decides }).data;
  const [editing, setEditing] = useState(false);
  if (!limit) return null;
  return (
    <Panel waiting={limit.limit === null} className="flex flex-wrap items-center gap-4 p-5">
      <p className="flex-1">
        <b className="block text-lg">
          {limit.limit === null
            ? "حدد سقف الشركة حتى يعمل الدفع عند التسليم"
            : `مُنح ${formatNumber(limit.granted)} من ${formatNumber(limit.limit)}`}
        </b>
        <span className="text-muted">أكثر ما تدفعه الشركة للتجار كلهم قبل أن يصل نقدهم</span>
      </p>
      <Button variant="secondary" onClick={() => setEditing(true)}>
        {limit.limit === null ? "حدد السقف" : "غيّره"}
      </Button>
      {editing && <LimitDialog current={limit.limit} onClose={() => setEditing(false)} />}
    </Panel>
  );
}

function LimitDialog({ current, onClose }: { current: number | null; onClose: () => void }) {
  const save = useSave((limit: number) =>
    api("/early-pay-limit", { method: "PUT", body: { limit } }),
  );
  return (
    <Dialog
      title="سقف الشركة"
      description="خفضه لا يوقف من يعمل، ويمنع منح سقف جديد فوقه"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(Number(formObject(event).limit), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="المبلغ"
          name="limit"
          type="number"
          inputMode="numeric"
          min={0}
          dir="ltr"
          required
          defaultValue={current ?? ""}
          error={fieldErrors(save.error).limit}
        />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

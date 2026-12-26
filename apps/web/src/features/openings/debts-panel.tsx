"use client";

import { can, type Opening } from "@dahab/shared";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { AmountField } from "./amount-dialog";
import { PersonField } from "./person-field";

/** سلف وأقساط ضرر وقّعها موظفو الفرع. بلا ورقة لا تُنقل */
export function DebtsPanel({ opening: { id, debts } }: { opening: Opening }) {
  const me = useMe();
  const mayEdit = me.scope === "company" && can(me, "openings.check");
  const [adding, setAdding] = useState(false);
  const remove = useSave((debtId: number) =>
    api(`/openings/${id}/debts/${debtId}`, { method: "DELETE" }),
  );
  if (!mayEdit && debts.length === 0) return null;
  return (
    <Panel>
      <PanelTitle
        aside={
          mayEdit && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              أضف ديناً
            </Button>
          )
        }
      >
        ديون الموظفين
      </PanelTitle>
      <Rows>
        {debts.map(({ id: debtId, userName, amount, instalment, reason, paper }) => (
          <Row
            key={debtId}
            title={userName}
            detail={`${reason}، القسط ${formatNumber(instalment)}، الورقة ${paper}`}
            aside={
              <>
                <b className="tabular-nums">{formatNumber(amount)}</b>
                {mayEdit && (
                  <Button
                    variant="quiet"
                    aria-label={`احذف دين ${userName}`}
                    busy={remove.isPending && remove.variables === debtId}
                    onClick={() => remove.mutate(debtId)}
                  >
                    احذف
                  </Button>
                )}
              </>
            }
          />
        ))}
      </Rows>
      {debts.length === 0 && (
        <p className="px-5 pb-5 text-muted">لا دين على أحد. اكتب ما له ورقة موقّعة فقط.</p>
      )}
      <FormError error={remove.error} />
      {adding && <DebtDialog id={id} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

function DebtDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const save = useSave(({ amount, instalment, ...fields }: Record<string, string>) =>
    api(`/openings/${id}/debts`, {
      method: "POST",
      body: { ...fields, amount: Number(amount), instalment: Number(instalment) },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="دين على موظف" description="من ورقة وقّعها هو" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <PersonField openingId={id} error={errors.userId} />
        <AmountField label="ما بقي عليه، د.ع" name="amount" min={1} error={errors.amount} />
        <AmountField label="القسط، د.ع" name="instalment" min={1} error={errors.instalment} />
        <TextField label="عن ماذا؟" name="reason" required error={errors.reason} />
        <TextField label="رقم الورقة الموقّعة" name="paper" required error={errors.paper} />
        <FormActions save={save} label="أضفه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

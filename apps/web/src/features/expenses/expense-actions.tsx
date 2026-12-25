"use client";

import type { Expense, ExpenseAction } from "@dahab/shared";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** الموافقة والدفع بضغطة، والرفض والإلغاء بسبب مكتوب */
export function ExpenseActions({ expense: { id, amount, actions } }: { expense: Expense }) {
  const [refusing, setRefusing] = useState<"reject" | "cancel">();
  const save = useSave((step: string) => api(`/expenses/${id}/${step}`, { method: "POST" }));
  const has = (action: ExpenseAction) => actions.includes(action);
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {has("approve") && (
        <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate("approve")}>
          وافق
        </Button>
      )}
      {has("pay") && (
        <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate("pay")}>
          دفعت {formatNumber(amount)}
        </Button>
      )}
      {has("reject") && (
        <Button variant="quiet" onClick={() => setRefusing("reject")}>
          ارفض
        </Button>
      )}
      {has("cancel") && !has("reject") && (
        <Button variant="quiet" onClick={() => setRefusing("cancel")}>
          ألغِه
        </Button>
      )}
      <FormError error={save.error} />
      {refusing && (
        <NoteDialog
          path={`/expenses/${id}/${refusing}`}
          title={refusing === "reject" ? "رفض المصروف" : "إلغاء المصروف"}
          label="السبب"
          action={refusing === "reject" ? "ارفضه" : "ألغِه"}
          onClose={() => setRefusing(undefined)}
        />
      )}
    </div>
  );
}

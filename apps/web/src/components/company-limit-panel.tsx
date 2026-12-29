"use client";

import { can, type Permission } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, Panel, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { companyLimitQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";

/** حد الشركة كلها على ما تدفعه للتجار قبل وصول ماله. قبل تحديده يبقى الباب مغلقاً */
export function CompanyLimitPanel({
  path,
  permission,
  question,
  about,
  effect,
}: {
  path: "early-pay-limit" | "advance-limit";
  permission: Permission;
  /** ما يُقرأ قبل تحديده */
  question: string;
  about: string;
  /** ما الذي يغيره خفضه */
  effect: string;
}) {
  const decides = can(useMe(), permission);
  const limit = useQuery({ ...companyLimitQuery(path), enabled: decides }).data;
  const [editing, setEditing] = useState(false);
  const save = useSave((amount: number) =>
    api(`/${path}`, { method: "PUT", body: { limit: amount } }),
  );
  if (!limit) return null;
  const close = () => setEditing(false);
  return (
    <Panel
      waiting={limit.limit === null}
      // قبل تحديده لا يعمل شيء تحته. وبعده يُراجع نادراً، فمكانه بعد ما ينتظر القرار
      className={clsx(
        "flex flex-wrap items-center gap-4 p-5",
        limit.limit === null && "order-first",
      )}
    >
      <p className="flex-1">
        <b className="block text-lg">
          {limit.limit === null
            ? question
            : `مُنح ${formatNumber(limit.granted)} من ${formatNumber(limit.limit)}`}
        </b>
        <span className="text-muted">{about}</span>
      </p>
      <Button variant="secondary" onClick={() => setEditing(true)}>
        {limit.limit === null ? "حدد المبلغ" : "غيّر الحد"}
      </Button>
      {editing && (
        <Dialog title="حد الشركة كلها" description={effect} onClose={close}>
          <form
            onSubmit={(event) => save.mutate(Number(formObject(event).limit), { onSuccess: close })}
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
              defaultValue={limit.limit ?? ""}
              error={fieldErrors(save.error).limit}
            />
            <FormActions save={save} label="احفظ" onCancel={close} />
          </form>
        </Dialog>
      )}
    </Panel>
  );
}

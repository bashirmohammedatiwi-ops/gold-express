"use client";

import type { OwnOrderTemplate, OwnSalesChannel } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, FormError, TextField } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { send } from "../api";

type Kind = "channels" | "templates";
type Details = Omit<OwnOrderTemplate, "id" | "name" | "storeId">;

/** حفظ الإعداد لا يحفظ نموذج الطلب المفتوح ولا يلغي التحذير عند مغادرته. */
function usePresetAction<T>(save: () => Promise<T>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: () => client.invalidateQueries({ queryKey: ["order-presets"] }),
  });
}

export function AddPreset({
  storeId,
  kind,
  fields,
  onAdded,
}: {
  storeId: number | null;
  onAdded: (item: OwnSalesChannel) => void;
} & ({ kind: "templates"; fields: Details } | { kind: "channels"; fields?: never })) {
  const [name, setName] = useState("");
  const add = usePresetAction(() =>
    send<OwnSalesChannel>(`/${kind}`, { storeId, name: name.trim(), ...fields }),
  );
  const valid = name.trim().length >= 2;
  const submit = () => {
    if (valid && !add.isPending) add.mutate(undefined, { onSuccess: onAdded });
  };
  return (
    <div className="grid gap-3">
      {fields && (
        <div className="rounded-control bg-sand p-3">
          <p className="font-semibold">
            {fields.description || "بدون وصف"} · عدد القطع {fields.pieces}
          </p>
          <p>
            {fields.codAmount === 0 ? "مدفوع مسبقاً" : formatMoney(fields.codAmount)}
            {fields.addsFee
              ? " وتُضاف أجرة المنطقة عند الاستخدام"
              : fields.codAmount > 0
                ? " مع التوصيل"
                : ""}
          </p>
        </div>
      )}
      <TextField
        label={fields ? "اسم النموذج" : "اسم قناة البيع"}
        value={name}
        minLength={2}
        maxLength={80}
        placeholder={fields ? "مثلاً، علبة عطر" : "مثلاً، الموقع الإلكتروني"}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
      />
      <FormError error={add.error} />
      <Button disabled={!valid} busy={add.isPending} onClick={submit}>
        {fields ? "احفظ النموذج" : "أضف القناة"}
      </Button>
    </div>
  );
}

export function RemovePreset({
  kind,
  item,
  onRemoved,
}: {
  kind: Kind;
  item: OwnSalesChannel;
  onRemoved?: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const remove = usePresetAction(() => send(`/${kind}/${item.id}`, undefined, "DELETE"));
  const title = kind === "channels" ? "عطّل القناة" : "احذف النموذج";
  if (!asking)
    return (
      <Button variant="quiet" onClick={() => setAsking(true)}>
        {title}
      </Button>
    );
  return (
    <div className="grid w-full gap-2">
      <p>
        {kind === "channels"
          ? "سيبقى اسم القناة في تقارير الطلبات السابقة، وتصبح نماذجها بلا قناة."
          : "يبقى كل طلب أضفته بهذا النموذج."}
      </p>
      <FormError error={remove.error} />
      <div className="flex flex-wrap gap-1">
        <Button
          variant="danger"
          busy={remove.isPending}
          onClick={() => remove.mutate(undefined, { onSuccess: () => onRemoved?.() })}
        >
          نعم، {title}
        </Button>
        <Button variant="quiet" disabled={remove.isPending} onClick={() => setAsking(false)}>
          تراجع
        </Button>
      </div>
    </div>
  );
}

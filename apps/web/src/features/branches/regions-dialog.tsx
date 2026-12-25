"use client";

import type { Region } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  ListState,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { regionsQuery, useSave } from "@/lib/queries";

export function RegionsDialog({ onClose }: { onClose: () => void }) {
  const query = useQuery(regionsQuery);
  const add = useSave((name: string) => api("/regions", { method: "POST", body: { name } }));
  return (
    <Dialog
      title="الأقاليم"
      description="الإقليم يجمع عدة فروع تحت مدير واحد، وهو اختياري."
      onClose={onClose}
    >
      <ul className="mb-5 divide-y divide-line rounded-control border border-line">
        {query.data?.map((region) => (
          <RegionRow key={region.id} region={region} />
        ))}
      </ul>
      <ListState query={query} empty={query.data?.length === 0} emptyText="لا توجد أقاليم بعد." />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          add.mutate(String(new FormData(form).get("name")), { onSuccess: () => form.reset() });
        }}
        className="flex flex-col gap-3"
      >
        <TextField label="إقليم جديد" name="name" required error={fieldErrors(add.error).name} />
        <FormError error={add.error} />
        <Button type="submit" busy={add.isPending} className="self-end">
          إضافة
        </Button>
      </form>
    </Dialog>
  );
}

function RegionRow({ region }: { region: Region }) {
  const [editing, setEditing] = useState(false);
  const save = useSave((body: object) => api(`/regions/${region.id}`, { method: "PATCH", body }));
  if (!editing) {
    return (
      <li className="flex items-center justify-between gap-3 px-4 py-1.5">
        <span className="flex flex-wrap items-center gap-2">
          {region.name}
          <span className="text-xs text-muted">الفروع: {formatNumber(region.branchCount)}</span>
          {!region.isActive && <Badge tone="bad">متوقف</Badge>}
        </span>
        <Button
          variant="quiet"
          className="px-2.5!"
          aria-label={`تعديل ${region.name}`}
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden className="size-4" />
        </Button>
      </li>
    );
  }
  const errors = fieldErrors(save.error);
  return (
    <li className="p-4">
      <form
        onSubmit={(event) => {
          const { name, isActive } = formObject(event);
          save.mutate(
            { name, isActive: isActive === "true" },
            { onSuccess: () => setEditing(false) },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <TextField
          label="اسم الإقليم"
          name="name"
          defaultValue={region.name}
          required
          error={errors.name}
        />
        <SelectField
          label="الحالة"
          name="isActive"
          defaultValue={String(region.isActive)}
          hint="المتوقف لا يُختار لفرع جديد"
        >
          <option value="true">يعمل</option>
          <option value="false">متوقف</option>
        </SelectField>
        <FormActions save={save} label="حفظ" onCancel={() => setEditing(false)} />
      </form>
    </li>
  );
}

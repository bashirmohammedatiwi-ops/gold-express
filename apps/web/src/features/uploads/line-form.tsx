"use client";

import {
  GOVERNORATES,
  governorateNamed,
  UPLOAD_FIELD_CODES,
  UPLOAD_FIELDS,
  type UploadField,
  type UploadLine,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button, FormError, More, SelectField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { areasQuery, useSave } from "@/lib/queries";

const FIRST = ["phone", "name", "area", "address", "amount", "reference"] as const;
const REST = UPLOAD_FIELD_CODES.filter(
  (field) => field !== "province" && !FIRST.some((first) => first === field),
);
const IN_DIGITS: readonly UploadField[] = ["phone", "phone2", "amount", "value", "pieces"];

/** السطر يُصحح في مكانه بما كُتب في الملف. لا يُرسل إلا ما تغيّر */
export function LineForm({
  uploadId,
  line,
  onClose,
  onSaved,
}: {
  uploadId: number;
  line: UploadLine;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [province, setProvince] = useState(line.values.province ?? "");
  const governorate = governorateNamed(province);
  const areas = (useQuery(areasQuery).data ?? []).filter(
    (area) => area.isActive && area.governorate === governorate,
  );
  const areaNames = useId();
  const save = useSave(async (values: object) => {
    await api(`/shipment-uploads/${uploadId}/lines/${line.line}`, {
      method: "PATCH",
      body: { values },
    });
    // قد يختفي السطر من التصفية عند تحديث القائمة، فنبلّغها قبل ذلك.
    onSaved();
  });
  const field = (name: UploadField) => (
    <TextField
      key={name}
      label={UPLOAD_FIELDS[name]}
      name={name}
      defaultValue={line.values[name] ?? ""}
      autoComplete="off"
      {...(IN_DIGITS.includes(name) && { inputMode: "numeric", dir: "ltr" })}
      {...(name === "reference" && { dir: "ltr" })}
      {...(name === "area" && { list: areaNames })}
    />
  );
  return (
    <form
      aria-label={`تصحيح السطر ${line.line}`}
      className="grid gap-4 rounded-control bg-sand p-4"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      onSubmit={(event) => {
        const written = formObject(event);
        const changed = Object.entries(written).filter(
          ([name, value]) => value.trim() !== (line.values[name as UploadField] ?? ""),
        );
        if (changed.length === 0) return onClose();
        save.mutate(Object.fromEntries(changed));
      }}
    >
      <p className="font-bold">تصحيح السطر {line.line}</p>
      {line.text && <p className="font-semibold text-bad">{line.text}</p>}
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {field("phone")}
        {field("name")}
        <SelectField
          label={UPLOAD_FIELDS.province}
          name="province"
          value={province}
          onChange={(event) => setProvince(event.target.value)}
        >
          {/* ما كُتب في الملف بلفظه، حتى يختار غيره */}
          {!Object.values<string>(GOVERNORATES).includes(province) && (
            <option value={province}>{province || "اختر"}</option>
          )}
          {Object.entries(GOVERNORATES).map(([code, name]) => (
            <option key={code} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
        {FIRST.slice(2).map(field)}
      </div>
      <datalist id={areaNames}>
        {areas.map(({ id, name }) => (
          <option key={id} value={name} />
        ))}
      </datalist>
      <More label="بقية الحقول">
        <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {REST.map(field)}
        </div>
      </More>
      <FormError error={save.error} />
      <div className="flex justify-end gap-2.5">
        <Button variant="quiet" onClick={onClose}>
          اتركه
        </Button>
        <Button type="submit" busy={save.isPending}>
          احفظ السطر
        </Button>
      </div>
    </form>
  );
}

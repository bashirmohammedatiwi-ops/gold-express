"use client";

import {
  can,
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
import { formObject } from "@/lib/form";
import { areasQuery, useMe } from "@/lib/queries";
import { EditConflict, reviewChanged } from "./columns-form";
import { useUploadEdit } from "./use-upload-edit";

const FIRST = ["phone", "name", "area", "address", "amount", "reference"] as const;
const REST = UPLOAD_FIELD_CODES.filter(
  (field) => field !== "province" && !FIRST.some((first) => first === field),
);
const IN_DIGITS: readonly UploadField[] = ["phone", "phone2", "amount", "value", "pieces"];

/** السطر يُصحح في مكانه بما كُتب في الملف. لا يُرسل إلا ما تغيّر */
export function LineForm({
  uploadId,
  line: current,
  onClose,
  onSaved,
}: {
  uploadId: number;
  line: UploadLine;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [line] = useState(current);
  const [draft, setDraft] = useState(line.values);
  const province = draft.province ?? "";
  const governorate = governorateNamed(province);
  const allowed = can(useMe(), "branches.read");
  const directory = useQuery({ ...areasQuery, enabled: allowed && !!governorate });
  const areas =
    allowed && directory.isSuccess
      ? directory.data.filter((area) => area.isActive && area.governorate === governorate)
      : [];
  const areaNames = useId();
  const save = useUploadEdit(uploadId);
  const conflict =
    reviewChanged(save.error) || current.lineVersion !== line.lineVersion || !line.lineVersion;
  const changes = UPLOAD_FIELD_CODES.filter(
    (name) => (draft[name] ?? "").trim() !== (line.values[name] ?? "").trim(),
  );
  const field = (name: UploadField) => (
    <TextField
      key={name}
      label={UPLOAD_FIELDS[name]}
      name={name}
      value={draft[name] ?? ""}
      onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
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
      onKeyDown={(event) => event.key === "Escape" && !conflict && !save.isPending && onClose()}
      onSubmit={(event) => {
        const written = formObject(event);
        if (conflict || save.isPending) return;
        if (!changes.length) return onClose();
        const values = Object.fromEntries(changes.map((name) => [name, written[name]]));
        save.mutate(
          {
            path: `/shipment-uploads/${uploadId}/lines/${line.line}`,
            method: "PATCH",
            body: { values, expectedLineVersion: line.lineVersion },
          },
          { onSuccess: onSaved },
        );
      }}
    >
      <p className="font-bold">تصحيح السطر {line.line}</p>
      {line.text && <p className="font-semibold text-bad">{line.text}</p>}
      <fieldset className="grid min-w-0 gap-3" disabled={conflict || save.isPending}>
        <div className="grid min-w-0 items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {field("phone")}
          {field("name")}
          <SelectField
            label={UPLOAD_FIELDS.province}
            name="province"
            value={province}
            onChange={(event) => setDraft({ ...draft, province: event.target.value })}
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
      </fieldset>
      {conflict ? (
        <EditConflict
          draft={changes.map(
            (name) => `${UPLOAD_FIELDS[name]}: ${draft[name]?.trim() || "مسح الحقل"}`,
          )}
          onReload={async () => {
            if (!(await save.reload())) return false;
            onClose();
            return true;
          }}
        />
      ) : (
        <FormError error={save.error} />
      )}
      <div className="flex justify-end gap-2.5">
        <Button variant="quiet" disabled={conflict || save.isPending} onClick={onClose}>
          اتركه
        </Button>
        <Button type="submit" busy={save.isPending} disabled={conflict}>
          احفظ السطر
        </Button>
      </div>
    </form>
  );
}

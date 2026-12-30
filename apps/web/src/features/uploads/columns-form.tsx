"use client";

import {
  NEEDED_COLUMNS,
  type StaffUpload,
  UPLOAD_FIELD_CODES,
  UPLOAD_FIELDS,
  type UploadField,
} from "@dahab/shared";
import { useState } from "react";
import { Button, CheckLine, CopyButton, FormError, Notice, SelectField } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useUploadEdit } from "./use-upload-edit";

const isNeeded = (field: UploadField) => NEEDED_COLUMNS.some((needed) => needed === field);
export const reviewChanged = (error: unknown) =>
  error instanceof RequestError &&
  error.status === 409 &&
  (error.code === "review_changed" || error.code === "already_created");

/** تبقى المسوّدة في الصفحة فقط. لا نعيد إرسالها على نسخة لم يراجعها الموظف. */
export function EditConflict({
  draft,
  onReload,
}: {
  draft: string[];
  onReload: () => Promise<boolean>;
}) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Notice tone="warn">
      <div className="grid min-w-0 gap-2 wrap-anywhere">
        <b role="alert">تغيّرت بيانات الملف. لم تُحفظ تعديلاتك.</b>
        {draft.length > 0 && (
          <>
            <p>احتفظ بما تحتاجه من المسودّة قبل تحميل النسخة الأحدث.</p>
            <p
              dir="auto"
              className="max-h-36 select-text overflow-y-auto rounded-control bg-panel p-2 text-sm whitespace-pre-wrap text-ink"
            >
              {draft.join("\n")}
            </p>
          </>
        )}
        {failed && <p role="alert">تعذّر تحديث الملف. بقيت مسوّدتك هنا.</p>}
        <div className="flex flex-wrap gap-2">
          {draft.length > 0 && (
            <CopyButton
              text={draft.join("\n")}
              labels={{ idle: "انسخ تعديلاتي", copied: "تم النسخ", failed: "انسخ النص يدوياً" }}
            />
          )}
          <Button
            className="h-auto! min-h-11 whitespace-normal!"
            busy={loading}
            onClick={async () => {
              setLoading(true);
              try {
                setFailed(!(await onReload()));
              } catch {
                setFailed(true);
              } finally {
                setLoading(false);
              }
            }}
          >
            {draft.length ? "اترك المسودّة وحمّل الأحدث" : "حمّل النسخة الأحدث"}
          </Button>
        </div>
      </div>
    </Notice>
  );
}

type Props = { upload: StaffUpload; onSaved?: () => void };
export function ColumnsForm(props: Props) {
  const [revision, reset] = useState(0);
  return (
    <Mapping
      key={revision}
      {...props}
      onReloaded={() => (props.onSaved ? props.onSaved() : reset(revision + 1))}
    />
  );
}

/** تُثبّت الأعمدة من لحظة فتح النموذج حتى الحفظ أو التخلّي الصريح عن المسوّدة. */
function Mapping({ upload: current, onSaved, onReloaded }: Props & { onReloaded: () => void }) {
  const [upload] = useState(current);
  const [inThousands, setInThousands] = useState(upload.inThousands);
  const [chosen, setChosen] = useState(
    () => new Map(upload.columns.map(({ field, column }) => [field, column])),
  );
  const save = useUploadEdit(upload.id);
  const conflict =
    reviewChanged(save.error) ||
    current.reviewVersion !== upload.reviewVersion ||
    !upload.reviewVersion;
  const header = (column: number) => upload.headers[column] || `العمود ${column + 1}`;
  const draft = UPLOAD_FIELD_CODES.flatMap((field) => {
    const before = upload.columns.find((c) => c.field === field)?.column;
    const now = chosen.get(field);
    return now === before
      ? []
      : [`${UPLOAD_FIELDS[field]}: ${now === undefined ? "ليس في الملف" : header(now)}`];
  });
  if (inThousands !== upload.inThousands)
    draft.push(inThousands ? "المبالغ بالألف" : "المبالغ بالدينار");
  return (
    <form
      aria-label="اختيار أعمدة الملف"
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        const fields = formObject(event);
        if (conflict || save.isPending) return;
        const columns = UPLOAD_FIELD_CODES.flatMap((field) => {
          const column = numberOrNull(fields[field]);
          return column === null ? [] : [{ field, column }];
        });
        save.mutate(
          {
            path: `/shipment-uploads/${upload.id}/columns`,
            method: "PUT",
            body: { columns, inThousands, expectedReviewVersion: upload.reviewVersion },
          },
          { onSuccess: () => onSaved?.() },
        );
      }}
    >
      <fieldset disabled={conflict || save.isPending} className="grid min-w-0 gap-4">
        <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
          {UPLOAD_FIELD_CODES.map((field) => (
            <SelectField
              key={field}
              label={UPLOAD_FIELDS[field]}
              name={field}
              value={chosen.get(field) ?? ""}
              required={isNeeded(field)}
              onChange={(event) => {
                const next = new Map(chosen);
                if (event.target.value === "") next.delete(field);
                else next.set(field, Number(event.target.value));
                setChosen(next);
              }}
            >
              <option value="">{isNeeded(field) ? "اختر" : "ليس في الملف"}</option>
              {upload.headers.map((_, column) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: رقم العمود هو هويته
                <option key={column} value={column}>
                  {header(column)}
                </option>
              ))}
            </SelectField>
          ))}
        </div>
        <CheckLine checked={inThousands} onChange={setInThousands}>
          المبالغ مكتوبة بالألف: 45 تعني 45,000
        </CheckLine>
      </fieldset>
      {conflict ? (
        <EditConflict
          draft={draft}
          onReload={async () => {
            if (!(await save.reload())) return false;
            onReloaded();
            return true;
          }}
        />
      ) : (
        <FormError error={save.error} />
      )}
      <Button type="submit" disabled={conflict} busy={save.isPending} className="justify-self-end">
        اقرأ الملف بهذه الأعمدة
      </Button>
    </form>
  );
}

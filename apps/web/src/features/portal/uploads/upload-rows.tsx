"use client";

import { GOVERNORATES, inOrderWords, UPLOAD_FIELDS, type Upload } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  Notice,
  Panel,
  PanelTitle,
  Table,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { ownFile, send } from "../api";
import { UPLOADS } from "./queries";

type Row = Upload["refusedRows"][number];

/** أول ما فهمناه من الجاهز، يقارنه بملفه قبل أن يضيفه */
export const ReadyRows = ({ upload: { ready, readyRows } }: { upload: Upload }) => (
  <Panel>
    <PanelTitle>هكذا قرأناها</PanelTitle>
    <Table head={["الزبون", "السطر", "إلى", "المبلغ"]}>
      {readyRows.map(({ line, name, phone, governorate, areaName, amount }) => (
        <tr key={line}>
          <td className="max-md:flex-1">
            <Customer name={name} phone={phone} />
          </td>
          <td className="tabular-nums">{formatNumber(line)}</td>
          <td>
            {GOVERNORATES[governorate]}
            {areaName && `، ${areaName}`}
          </td>
          <td data-beside className="font-semibold tabular-nums">
            {amount === 0 ? "مدفوع" : formatMoney(amount)}
          </td>
        </tr>
      ))}
    </Table>
    <Others count={ready - readyRows.length} />
  </Panel>
);

/** المرفوض بسببه: يصحح السطر هنا، أو ينزّل المرفوض كله ويصححه في Excel */
export function Refused({ upload }: { upload: Upload }) {
  const { id, refused, refusedRows } = upload;
  const save = useMutation({
    mutationFn: () => ownFile(`/exports/my-upload?id=${id}&format=xlsx`),
  });
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate(undefined)}>
            <FileDown aria-hidden className="size-5" />
            نزّلها في ملف
          </Button>
        }
      >
        تحتاج تصحيحاً: {formatNumber(refused)}
      </PanelTitle>
      <p className="px-5 pb-3 text-muted">
        صحح السطر هنا. وإذا كانت كثيرة فنزّلها وحدها مع أسبابها، ثم ارفع الملف المصحح.
      </p>
      <FormError error={save.error} />
      <UploadRows upload={upload} rows={refusedRows} all={refused} why="ما ينقصه" />
    </Panel>
  );
}

export function UploadRows({
  upload,
  rows,
  all,
  why,
}: {
  upload: Upload;
  rows: readonly Row[];
  all: number;
  why: string;
}) {
  const [correcting, setCorrecting] = useState<Row>();
  return (
    <>
      <Table head={["الزبون", "السطر", why, ""]}>
        {rows.map((row) => (
          <tr key={row.line}>
            <td className="max-md:flex-1">
              <Customer name={row.name} phone={row.phone} />
            </td>
            <td className="tabular-nums">{formatNumber(row.line)}</td>
            <td className="max-md:basis-full">{inOrderWords(row.text)}</td>
            <td className="md:text-end">
              <Button variant="quiet" onClick={() => setCorrecting(row)}>
                صححه
                <span className="sr-only">: السطر {formatNumber(row.line)}</span>
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <Others count={all - rows.length} />
      {correcting && (
        <CorrectRow upload={upload} row={correcting} onClose={() => setCorrecting(undefined)} />
      )}
    </>
  );
}

/** السطر كما كتبه، بأسماء حقولنا. بعد الحفظ يُقرأ من جديد: يصير جاهزاً، أو يعود بسبب آخر */
function CorrectRow({ upload, row, onClose }: { upload: Upload; row: Row; onClose: () => void }) {
  const save = useSave((body: object) =>
    send<Upload>(`${UPLOADS}/${upload.id}/lines/${row.line}`, body, "PATCH"),
  );
  const again = save.data?.refusedRows.find(({ line }) => line === row.line);
  return (
    <Dialog title={`السطر ${formatNumber(row.line)}`} wide onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          const fields = formObject(event);
          const values = Object.fromEntries(
            row.values.map(({ field }) => [field, fields[field] ?? ""]),
          );
          save.mutate(
            { values },
            {
              onSuccess: ({ refusedRows }) => {
                if (!refusedRows.some(({ line }) => line === row.line)) onClose();
              },
            },
          );
        }}
      >
        <Notice tone="warn">{inOrderWords((again ?? row).text)}</Notice>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {row.values.map(({ field, text }) => (
            <TextField
              key={field}
              label={UPLOAD_FIELDS[field]}
              name={field}
              defaultValue={text}
              dir={LATIN.has(field) ? "ltr" : undefined}
            />
          ))}
        </div>
        <FormActions save={save} label="احفظ السطر" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
const LATIN: ReadonlySet<string> = new Set(["phone", "phone2", "amount", "reference", "pieces"]);

const Customer = ({ name, phone }: Pick<Row, "name" | "phone">) => (
  <>
    {name || "بلا اسم"}
    {phone && (
      <span className="block text-xs text-muted">
        <bdi>{phone}</bdi>
      </span>
    )}
  </>
);

const Others = ({ count }: { count: number }) =>
  count > 0 ? <p className="px-5 py-4 text-muted">و{formatNumber(count)} غيرها.</p> : null;

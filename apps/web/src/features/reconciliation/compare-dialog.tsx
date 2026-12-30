"use client";

import {
  isReadable,
  type ReconcileReceived,
  STATEMENT_FIELD_CODES,
  STATEMENT_FIELDS,
  type StatementColumns,
} from "@dahab/shared";
import { FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FilePick } from "@/components/file-pick";
import { RadioCards } from "@/components/radio-cards";
import { Dialog, FormActions, fieldErrors, IconTile, Notice, SelectField } from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { type AskedPeriod, PeriodFields, thisMonth } from "./period-fields";
import type { ReconcileSide } from "./side";

const SHEETS = ".xlsx,.csv";
type Unread = Pick<ReconcileReceived, "headers" | "columns">;

/** كشف الشركة لفترة: من ملفها، أو من نظامها إذا كنا نتصل به. ثم تُفتح النتيجة */
export function CompareDialog({
  side,
  hasSystem = false,
  onClose,
}: {
  side: ReconcileSide;
  /** نقرأ كشفها من نظامها بلا ملف */
  hasSystem?: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [period, setPeriod] = useState<AskedPeriod>(thisMonth);
  const [source, setSource] = useState<"file" | "system">(hasSystem ? "system" : "file");
  const [file, setFile] = useState<File>();
  const [lacksFile, setLacksFile] = useState(false);
  const [unread, setUnread] = useState<Unread>();
  // يبقى نفسه إذا أُعيد الضغط بعد انقطاع، فلا تُسجل مطابقتان
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const again = () => setRequestId(crypto.randomUUID());
  const save = useSave(async (columns: StatementColumns | undefined) => {
    if (source === "system") {
      const body = { ...period, requestId };
      const { id } = await api<{ id: number }>(`/${side.list}/system`, { method: "POST", body });
      return { id, headers: [], columns: {} };
    }
    const query = { ...period, requestId, name: file?.name };
    return api<ReconcileReceived>(
      `/${side.list}${queryString({ ...query, columns: columns && JSON.stringify(columns) })}`,
      { method: "POST", body: file },
    );
  });
  const send = (columns?: StatementColumns) =>
    save.mutate(columns, {
      onSuccess: ({ id, ...rest }) => {
        if (id === null) return setUnread(rest);
        router.push(`${side.screens}/${id}`);
        onClose();
      },
    });
  const errors = fieldErrors(save.error);
  const change = (next: Partial<AskedPeriod>) => {
    setPeriod((before) => ({ ...before, ...next }));
    again();
  };

  if (unread) {
    return (
      <Dialog
        title="أي عمود لأي شيء؟"
        description="لم نعرف أعمدة هذا الملف من أسمائها. اخترها مرة واحدة، ونتذكرها في المرة القادمة."
        wide
        onClose={onClose}
      >
        <ColumnsForm
          unread={unread}
          save={save}
          onPick={send}
          onBack={() => setUnread(undefined)}
        />
      </Dialog>
    );
  }
  return (
    <Dialog
      title="مطابقة كشف"
      description="نقارنه بما عندنا سطراً سطراً. لا يتغير بها مال ولا شحنة."
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setLacksFile(source === "file" && !file);
          if (source === "system" || file) send();
        }}
      >
        {hasSystem && (
          <RadioCards
            title="من أين نأخذ كشفها؟"
            name="source"
            options={[
              { value: "system", label: "من نظامها الآن", about: "نقرؤه بأنفسنا، بلا ملف" },
              { value: "file", label: "من ملف أرسلته", about: "Excel أو CSV" },
            ]}
            chosen={source}
            onChoose={setSource}
            error={undefined}
          />
        )}
        <PeriodFields period={period} words={side.words} errors={errors} onChange={change} />
        {source === "file" && (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-3 rounded-control border border-line bg-sand p-3.5">
              <IconTile icon={FileSpreadsheet} tone="brand" />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <b className="block font-semibold">{file ? file.name : "ملف الكشف"}</b>
                <span className="text-xs text-muted">
                  Excel أو CSV كما هو، فيه رقم الشحنة وحالها أو مبلغها
                </span>
              </span>
              <FilePick
                label={file ? "غيره" : "اختر الملف"}
                name="ملف الكشف"
                accept={SHEETS}
                onPick={(picked) => {
                  setFile(picked);
                  setLacksFile(false);
                  again();
                }}
              />
            </div>
            {lacksFile && <Notice tone="bad">اختر ملف الكشف أولاً.</Notice>}
            {errors.file && <Notice tone="bad">{errors.file}</Notice>}
          </div>
        )}
        <FormActions save={save} label="طابق" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function ColumnsForm({
  unread: { headers, columns },
  save,
  onPick,
  onBack,
}: {
  unread: Unread;
  save: { error: Error | null; isPending: boolean };
  onPick: (columns: StatementColumns) => void;
  onBack: () => void;
}) {
  const [lacks, setLacks] = useState(false);
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        const fields = formObject(event);
        const picked = Object.fromEntries(
          STATEMENT_FIELD_CODES.flatMap((field) => {
            const column = numberOrNull(fields[field]);
            return column === null ? [] : [[field, column]];
          }),
        );
        setLacks(!isReadable(picked));
        if (isReadable(picked)) onPick(picked);
      }}
    >
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {STATEMENT_FIELD_CODES.map((field) => (
          <SelectField
            key={field}
            label={STATEMENT_FIELDS[field]}
            name={field}
            defaultValue={columns[field] ?? ""}
          >
            <option value="">ليس في الملف</option>
            {headers.map((header, column) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: رقم العمود هو هويته
              <option key={column} value={column}>
                {header || `العمود ${column + 1}`}
              </option>
            ))}
          </SelectField>
        ))}
      </div>
      {lacks && <Notice tone="bad">يلزم عمود لرقم الشحنة، وعمود لحالها أو لمبلغها.</Notice>}
      {fieldErrors(save.error).file && <Notice tone="bad">{fieldErrors(save.error).file}</Notice>}
      <FormActions save={save} label="طابق بهذه الأعمدة" onCancel={onBack} />
    </form>
  );
}

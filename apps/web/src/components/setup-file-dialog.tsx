"use client";

import {
  counted,
  type FeeChange,
  SETUP_FILE_LABELS,
  type SetupFileKind,
  type SetupResult,
} from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { api, queryString } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { FilePick } from "./file-pick";
import { Button, Dialog, FormError, fieldErrors, Lines, Notice } from "./ui";

/** ملف إعداد: نفحصه أولاً ونعرض ما سيتغير، ثم يُحفظ كله أو لا يُحفظ منه شيء */
export function SetupFileDialog({
  kind,
  title,
  query = {},
  children,
  onClose,
}: {
  kind: SetupFileKind;
  title: string;
  /** يُرسل مع الملف. إذا تبدّل بعد الفحص يُفحص الملف من جديد */
  query?: Record<string, string | number | null>;
  children?: ReactNode;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<{ file: File; checkedFor: string }>();
  const now = JSON.stringify(query);
  const send = (file: File, save: boolean) =>
    api<SetupResult>(`/${kind}/file${queryString({ ...query, save: String(save) })}`, {
      method: "PUT",
      body: file,
    });
  const check = useMutation({ mutationFn: (file: File) => send(file, false) });
  const save = useSave((file: File) => send(file, true));
  const template = useMutation({ mutationFn: () => downloadFile(`/${kind}/template`) });
  const checkIt = (file: File) => {
    setPicked({ file, checkedFor: now });
    save.reset();
    check.mutate(file);
  };

  if (save.data?.isSaved) {
    return (
      <Dialog title="حُفظ الملف" onClose={onClose}>
        <div className="grid gap-4">
          <Counts result={save.data} />
          {save.data.waiting > 0 && <Waiting />}
          <Button className="justify-self-end" onClick={onClose}>
            تم
          </Button>
        </div>
      </Dialog>
    );
  }
  // بين الفحص والحفظ قد يغيّر غيره شيئاً، فيعود الحفظ بأسبابه
  const result = save.data ?? check.data;
  const isStale = picked !== undefined && picked.checkedFor !== now;
  const error = save.error ?? check.error;
  const { file: refused } = fieldErrors(error);
  const nothing = result && result.added + result.changed + result.waiting === 0;
  return (
    <Dialog
      title={title}
      description="املأ القالب، أو نزّل ما عندنا الآن من «تنزيل» وعدّله. نفحصه أولاً ولا نحفظ شيئاً."
      onClose={onClose}
    >
      <div className="grid gap-4">
        {children}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="quiet" busy={template.isPending} onClick={() => template.mutate()}>
            نزّل القالب
          </Button>
          <FilePick
            label={picked ? "اختر ملفاً آخر" : "اختر الملف"}
            name={`ملف ${SETUP_FILE_LABELS[kind]}`}
            accept=".xlsx,.csv"
            busy={check.isPending}
            onPick={checkIt}
          />
          {picked && <span className="text-sm text-muted wrap-anywhere">{picked.file.name}</span>}
        </div>
        {refused ? (
          <Notice tone="bad">{refused}</Notice>
        ) : (
          <FormError error={error ?? template.error} />
        )}
        {picked && isStale && (
          <Button variant="secondary" busy={check.isPending} onClick={() => checkIt(picked.file)}>
            افحصه من جديد بالتاريخ الجديد
          </Button>
        )}
        {picked && result && !isStale && !check.isPending && (
          <>
            {result.refused > 0 ? (
              <Problems result={result} />
            ) : (
              <>
                <Counts result={result} />
                {result.fees.length > 0 && <Fees fees={result.fees} />}
                {result.waiting > 0 && <Waiting />}
                {nothing && <Notice tone="neutral">كل ما في الملف موجود عندنا كما هو.</Notice>}
              </>
            )}
            {result.refused === 0 && !nothing && (
              <Button
                variant="gold"
                className="justify-self-end"
                busy={save.isPending}
                onClick={() => save.mutate(picked.file)}
              >
                احفظ: {changesOf(result)}
              </Button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

/** ما سيُحفظ بعدده، فيُقرأ قبل الضغط */
const changesOf = ({ added, changed, waiting }: SetupResult): string =>
  [
    added > 0 && `${formatNumber(added)} جديد`,
    changed > 0 && `${formatNumber(changed)} يتغيّر`,
    waiting > 0 && `${formatNumber(waiting)} ينتظر الموافقة`,
  ]
    .filter(Boolean)
    .join("، ");

const Counts = ({ result: { added, changed, same, waiting } }: { result: SetupResult }) => (
  <Lines
    items={[
      ["جديد", formatNumber(added)],
      ["يتغيّر", formatNumber(changed)],
      ...(waiting > 0 ? [["ينتظر الموافقة", formatNumber(waiting)] as [string, string]] : []),
      ["كما هو", formatNumber(same)],
    ]}
  />
);

/** صفر ناقص أو زائد يظهر هنا قبل أن يدفعه أحد */
const Fees = ({ fees }: { fees: FeeChange[] }) => (
  <section className="grid gap-2">
    <h3 className="font-bold">راجع الأسعار، والأكبر فرقاً أولاً</h3>
    <ul
      aria-label="الأسعار قبل الملف وبعده"
      className="max-h-72 divide-y divide-line overflow-y-auto"
    >
      {fees.map(({ line, place, before, after }) => (
        <li key={line} className="flex flex-wrap justify-between gap-x-4 py-2">
          <span>{place}</span>
          <span>
            <span className="text-muted">{feeText(before)} ثم </span>
            <strong>{feeText(after)}</strong>
          </span>
        </li>
      ))}
    </ul>
  </section>
);
const feeText = (fee: number | null) => (fee === null ? "بلا سعر" : formatMoney(fee));

const Waiting = () => (
  <Notice tone="warn">
    ما ينتظر أقل من السعر المسموح، وعلى القائمة تجار. يبقى سعرها الحالي حتى يوافق شخص آخر من الإدارة
    العامة.
  </Notice>
);

function Problems({ result: { refused, problems } }: { result: SetupResult }) {
  return (
    <section className="grid gap-2">
      <Notice tone="bad">
        لا يُحفظ شيء قبل تصحيح {counted(refused, "line", "object")}. صحّح الملف ثم اختره من جديد.
      </Notice>
      <ul className="divide-y divide-line">
        {problems.map(({ line, problem }) => (
          <li key={line} className="py-2">
            <strong>السطر {line}:</strong> {problem}
          </li>
        ))}
      </ul>
      {refused > problems.length && (
        <p className="text-sm text-muted">هذه أولها. الباقي يظهر بعد تصحيحها.</p>
      )}
    </section>
  );
}

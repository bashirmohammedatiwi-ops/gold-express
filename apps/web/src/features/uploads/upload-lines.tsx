"use client";

import {
  LABELS_BY_NUMBER,
  type StaffUpload,
  UPLOAD_LINE_STATE_CODES,
  UPLOAD_LINE_STATES,
  type UploadLine,
  type UploadLineState,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  Button,
  ListState,
  LoadMore,
  Panel,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { formatNumber } from "@/lib/format";
import { uploadLinesQuery } from "@/lib/upload-queries";
import { LineForm } from "./line-form";

const HEAD = ["السطر", "الزبون", "إلى", "المبلغ", "ما فيه", ""];

/** أسطر الملف بحال واحدة. ما يحتاج عملاً أولاً */
export function UploadLines({ upload }: { upload: StaffUpload }) {
  const [picked, setPicked] = useState<UploadLineState>();
  const state = picked ?? UPLOAD_LINE_STATE_CODES.find((code) => upload[code] > 0) ?? "ready";
  const query = useInfiniteQuery(uploadLinesQuery(upload.id, state));
  const lines = query.data?.pages.flatMap(({ items }) => items) ?? [];
  const [open, setOpen] = useState<number>();
  const numbers = lines.flatMap(({ number }) => number ?? []);
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2.5 p-4">
        <Strip>
          {UPLOAD_LINE_STATE_CODES.map((code) => (
            <Toggle
              key={code}
              pressed={code === state}
              onChange={() => {
                setPicked(code);
                setOpen(undefined);
              }}
            >
              {UPLOAD_LINE_STATES[code]}: {formatNumber(upload[code])}
            </Toggle>
          ))}
        </Strip>
        {hundreds(numbers).map((some, i) => (
          <LabelsLink key={some[0]} variant="secondary" numbers={some}>
            {numbers.length > LABELS_BY_NUMBER
              ? `ملصقات ${i * LABELS_BY_NUMBER + 1} إلى ${i * LABELS_BY_NUMBER + some.length}`
              : `اطبع ملصقات المعروض: ${formatNumber(some.length)}`}
          </LabelsLink>
        ))}
      </div>
      {lines.length > 0 && (
        <Table head={HEAD}>
          {lines.map((line) =>
            line.line === open ? (
              <tr key={line.line}>
                <td colSpan={HEAD.length} className="max-md:basis-full max-md:before:hidden">
                  <LineForm uploadId={upload.id} line={line} onClose={() => setOpen(undefined)} />
                </td>
              </tr>
            ) : (
              <LineRow key={line.line} line={line} onFix={() => setOpen(line.line)} />
            ),
          )}
        </Table>
      )}
      <ListState query={query} empty={lines.length === 0} emptyText={EMPTY[state]} />
      <LoadMore query={query} />
    </Panel>
  );
}

const EMPTY: Record<UploadLineState, string> = {
  refused: "لا يوجد سطر مرفوض.",
  doubtful: "لا يوجد سطر يشبه غيره.",
  ready: "لا يوجد سطر جاهز ينتظر الإنشاء.",
  created: "لم تُنشأ شحنة من هذا الملف بعد.",
};

/** الملصقات تُطلب بأرقامها في الرابط، فتُقسم */
const hundreds = (numbers: string[]): string[][] =>
  Array.from({ length: Math.ceil(numbers.length / LABELS_BY_NUMBER) }, (_, i) =>
    numbers.slice(i * LABELS_BY_NUMBER, (i + 1) * LABELS_BY_NUMBER),
  );

function LineRow({ line, onFix }: { line: UploadLine; onFix: () => void }) {
  const { values, text, number, state } = line;
  return (
    <tr>
      <td className="tabular-nums">
        <span className="font-semibold md:hidden">السطر </span>
        {line.line}
      </td>
      <td>
        <span className="font-semibold">{values.name || "بلا اسم"}</span>
        <span className="block text-xs text-muted tabular-nums">
          <bdi>{values.phone || "بلا هاتف"}</bdi>
        </span>
      </td>
      <td className="wrap-anywhere">
        {[values.province, values.area].filter(Boolean).join("، ") || "بلا مكان"}
        <span className="block text-xs text-muted">{values.address}</span>
      </td>
      <td className="tabular-nums">{values.amount || "فارغ"}</td>
      <td className="max-md:basis-full">
        {number ? (
          <Link href={`/shipments/${number}`} className={textLink}>
            <bdi dir="ltr">{number}</bdi>
          </Link>
        ) : (
          <span className={state === "refused" ? "text-bad" : undefined}>
            {text ?? (line.isAreaKnown ? "جاهز" : "جاهز، ومنطقته يحددها فرع الوجهة")}
          </span>
        )}{" "}
        {line.fixed.length > 0 && <Badge tone="brand">صُحح هنا</Badge>}
      </td>
      <td className="text-end">
        {!number && (
          <Button variant="quiet" aria-label={`صحّح السطر ${line.line}`} onClick={onFix}>
            صحّح
          </Button>
        )}
      </td>
    </tr>
  );
}

"use client";

import {
  can,
  LABELS_BY_NUMBER,
  type StaffUpload,
  toLatinDigits,
  UPLOAD_FIELDS,
  UPLOAD_LINE_STATE_CODES,
  UPLOAD_LINE_STATES,
  type UploadLine,
  type UploadLineState,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { LabelsLink } from "@/features/shipments/labels-link";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { uploadLinesQuery, useUploadScope } from "@/lib/upload-queries";
import { LineForm } from "./line-form";

const HEAD = ["السطر", "الزبون", "إلى", "المبلغ", "ما فيه", ""];

/** أسطر الملف بحال واحدة. ما يحتاج عملاً أولاً */
export function UploadLines({ upload }: { upload: StaffUpload }) {
  const [picked, setPicked] = useState<UploadLineState>();
  const state = picked ?? UPLOAD_LINE_STATE_CODES.find((code) => upload[code] > 0) ?? "ready";
  const [lookup, setLookup] = useState("");
  const [settled, setSettled] = useState("");
  useEffect(() => {
    if (!lookup) return;
    const timer = window.setTimeout(() => setSettled(lookup), 220);
    return () => window.clearTimeout(timer);
  }, [lookup]);
  const typing = Boolean(lookup && lookup !== settled);
  const [corrected, setCorrected] = useState(false);
  const [chosen, setChosen] = useState("");
  const [saved, setSaved] = useState<number>();
  const issue =
    state === "refused" ? upload.issues.find(({ field }) => field === chosen)?.field : undefined;
  const scope = useUploadScope();
  const read = can(useMe(), "shipments.read");
  const options = uploadLinesQuery(
    upload.id,
    lookup ? { line: lookup } : { state, issue: issue ?? "", corrected: corrected ? "true" : "" },
  );
  const query = useInfiniteQuery({
    ...options,
    enabled: !typing,
    queryKey: [...options.queryKey, scope],
  });
  const lines = !typing && query.isSuccess ? query.data.pages.flatMap(({ items }) => items) : [];
  const [open, setOpen] = useState<number>();
  const clearFilters = () => {
    setOpen(undefined);
    setCorrected(false);
    setLookup("");
    setSettled("");
    setChosen("");
    setSaved(undefined);
  };
  const findLine = (value: string) => {
    const next = toLatinDigits(value)
      .replace(/[^0-9]/g, "")
      .replace(/^0+/, "")
      .slice(0, 9);
    if (next === lookup) return;
    clearFilters();
    setLookup(next);
  };
  const numbers = lines.flatMap(({ number }) => number ?? []);
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2.5 p-4">
        <Strip>
          {UPLOAD_LINE_STATE_CODES.map((code) => (
            <Toggle
              key={code}
              pressed={!lookup && code === state}
              onChange={() => {
                setPicked(code);
                clearFilters();
              }}
            >
              {UPLOAD_LINE_STATES[code]}: {formatNumber(upload[code])}
            </Toggle>
          ))}
        </Strip>
        {read &&
          hundreds(numbers).map((some, i) => (
            <LabelsLink key={some[0]} variant="secondary" numbers={some}>
              {numbers.length > LABELS_BY_NUMBER
                ? `ملصقات ${i * LABELS_BY_NUMBER + 1} إلى ${i * LABELS_BY_NUMBER + some.length}`
                : `اطبع ملصقات المعروض: ${formatNumber(some.length)}`}
            </LabelsLink>
          ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
        <SearchInput label="رقم السطر في كامل الملف" value={lookup} onChange={findLine} />
        {!lookup && state === "refused" && upload.issues.length > 0 && (
          <FilterSelect
            label="حقل الرفض"
            value={issue ?? ""}
            onChange={(event) => {
              setOpen(undefined);
              setSaved(undefined);
              setChosen(event.target.value);
            }}
          >
            <option value="">كل أسباب الرفض</option>
            {upload.issues.map(({ field, count }) => (
              <option key={field} value={field}>
                {field === "other" ? "أخرى" : UPLOAD_FIELDS[field]} ({formatNumber(count)})
              </option>
            ))}
          </FilterSelect>
        )}
        {!lookup && (
          <Toggle
            pressed={corrected}
            onChange={() => {
              setOpen(undefined);
              setCorrected(!corrected);
            }}
          >
            المصححة فقط
          </Toggle>
        )}
        {(lookup || corrected || issue) && (
          <Button variant="quiet" onClick={clearFilters}>
            ألغِ التصفية
          </Button>
        )}
      </div>
      {saved !== undefined && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-2 bg-brand-tint px-4 py-1 text-sm"
        >
          حُفظ السطر {formatNumber(saved)} وأُعيد فحص الملف.
          <Button variant="quiet" onClick={() => findLine(String(saved))}>
            اعرض نتيجة السطر
          </Button>
        </div>
      )}
      {typing ? (
        <div role="status" className="p-4 text-sm text-muted">
          البحث عن السطر {lookup}…
        </div>
      ) : (
        <>
          {lines.length > 0 && (
            <Table head={HEAD}>
              {lines.map((line) =>
                line.line === open ? (
                  <tr key={line.line}>
                    <td colSpan={HEAD.length} className="max-md:basis-full max-md:before:hidden">
                      <LineForm
                        uploadId={upload.id}
                        line={line}
                        onClose={() => setOpen(undefined)}
                        onSaved={() => {
                          setOpen(undefined);
                          setSaved(line.line);
                        }}
                      />
                    </td>
                  </tr>
                ) : (
                  <LineRow
                    key={line.line}
                    line={line}
                    read={read}
                    showState={Boolean(lookup)}
                    onFix={() => {
                      setSaved(undefined);
                      setOpen(line.line);
                    }}
                  />
                ),
              )}
            </Table>
          )}
          <ListState
            query={query}
            empty={lines.length === 0}
            emptyText={
              lookup
                ? "لا يوجد سطر بهذا الرقم في الملف."
                : corrected || issue
                  ? "لا توجد أسطر بهذه التصفية."
                  : EMPTY[state]
            }
          />
          <LoadMore query={query} />
        </>
      )}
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

function LineRow({
  line,
  onFix,
  showState,
  read,
}: {
  read: boolean;
  line: UploadLine;
  onFix: () => void;
  showState: boolean;
}) {
  const { values, text, number, state } = line;
  return (
    <tr>
      <td className="tabular-nums">
        <span className="font-semibold md:hidden">السطر </span>
        {line.line} {showState && <Badge tone="neutral">{UPLOAD_LINE_STATES[state]}</Badge>}
      </td>
      <td>
        {values.reference && (
          <span className="block wrap-anywhere text-xs text-muted">
            طلب <bdi>{values.reference}</bdi>
          </span>
        )}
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
        {number && !read ? (
          <bdi dir="ltr">{number}</bdi>
        ) : number ? (
          <Link href={`/shipments/${number}`} className={textLink}>
            <bdi dir="ltr">{number}</bdi>
          </Link>
        ) : (
          <span className={state === "refused" ? "text-bad" : undefined}>
            {text ?? (line.isAreaKnown ? "جاهز" : "جاهز، ومنطقته يحددها فرع الوجهة")}
          </span>
        )}{" "}
        {line.fixed.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge tone="brand">صُحح هنا</Badge>
            <span className="text-xs text-muted">
              {line.fixed.map((field) => UPLOAD_FIELDS[field]).join("، ")}
            </span>
          </div>
        )}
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

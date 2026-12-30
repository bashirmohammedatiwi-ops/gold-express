"use client";

import { ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Badge, Button, Dialog, Notice, TextArea, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { checkPapers, MAX_PAPERS, type Paper, readPapers } from "./paper-check";

export function PaperCount({ storeId }: { storeId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <ClipboardCheck aria-hidden className="size-5" />
        جرد الوصولات
      </Button>
      {open && <CountDialog storeId={storeId} onClose={() => setOpen(false)} />}
    </>
  );
}

function CountDialog({ storeId, onClose }: { storeId: string; onClose: () => void }) {
  const [written, setWritten] = useState("");
  const [results, setResults] = useState<Paper[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const { rows, error } = readPapers(written);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  function change(value: string) {
    setWritten(value);
    setResults([]);
    setProblem("");
  }
  async function match() {
    if (!rows.length || error || active.current) return;
    const current = new AbortController();
    active.current = current;
    setBusy(true);
    setProblem("");
    setResults(rows);
    await checkPapers(rows, storeId, current, setResults, (message) => {
      setResults([]);
      setProblem(message);
    });
    if (active.current === current) {
      active.current = null;
      setBusy(false);
    }
  }
  function cancel() {
    active.current?.abort();
    active.current = null;
    setBusy(false);
    setResults([]);
  }
  return (
    <Dialog
      wide
      title="جرد الوصولات الورقية"
      description={
        storeId
          ? "تطابق الأرقام مع كل طلبات المتجر المختار."
          : "تطابق الأرقام مع كل طلبات المتاجر المتاحة لك."
      }
      onClose={() => {
        active.current?.abort();
        active.current = null;
        onClose();
      }}
    >
      <div className="grid min-w-0 gap-3" data-instant>
        <TextArea
          label="أرقام الوصولات أو الملصقات"
          dir="ltr"
          rows={4}
          value={written}
          onChange={(event) => change(event.target.value)}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          hint={`الصق كل رقم في سطر أو استخدم القارئ مع Enter. الحد ${MAX_PAPERS} وصلاً.`}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <Button variant="secondary" onClick={cancel}>
              إيقاف المطابقة
            </Button>
          ) : (
            <Button onClick={match} disabled={!rows.length || Boolean(error)}>
              طابق الوصولات
            </Button>
          )}
          {!busy && written && (
            <Button variant="quiet" onClick={() => change("")}>
              مسح القائمة
            </Button>
          )}
          {!error && (
            <span className="text-sm text-muted tabular-nums">
              {formatNumber(rows.length)} من {MAX_PAPERS}
            </span>
          )}
        </div>
        <p className="text-xs text-muted">
          للمراجعة فقط. لا يُنشئ طلباً ولا يطلب مندوباً ولا يؤشّر طباعة الملصق.
        </p>
        {problem && <Notice tone="bad">{problem}</Notice>}
        {results.length > 0 && <Results rows={results} />}
      </div>
    </Dialog>
  );
}

const labels = {
  matched: ["مطابق", "good"],
  duplicate: ["مكرر", "warn"],
  unknown: ["غير معروف", "neutral"],
  many: ["أكثر من تطابق", "warn"],

  waiting: ["بانتظار المطابقة", "neutral"],
} as const;

function Results({ rows }: { rows: Paper[] }) {
  const counts = { matched: 0, duplicate: 0, unknown: 0, many: 0, waiting: 0 };
  for (const row of rows) counts[row.result.status]++;
  return (
    <>
      <div className="flex flex-wrap gap-2 rounded-control bg-sand p-3" role="status">
        {Object.entries(labels).map(([key, [label, tone]]) => {
          const count = counts[key as keyof typeof counts];
          return count || key === "matched" ? (
            <Badge key={key} tone={tone}>
              {label} {formatNumber(count)}
            </Badge>
          ) : null;
        })}
      </div>
      {counts.many > 0 && (
        <p className="text-sm text-muted">لتمييز الطلبات ذات الرقم المشترك، استخدم «اقرأ ملصقاً».</p>
      )}
      <ol className="divide-y divide-line">
        {rows.map(({ line, code, result }) => (
          <li key={line} className="flex flex-wrap items-center gap-2 py-3">
            <span className="text-xs text-muted">سطر {line}</span>
            <bdi className="min-w-0 flex-1 basis-28 break-all font-semibold">{code}</bdi>
            <Badge tone={labels[result.status][1]}>{labels[result.status][0]}</Badge>
            {result.status === "matched" && (
              <Link
                prefetch={false}
                target="_blank"
                rel="noopener noreferrer"
                href={`/orders/${result.number}`}
                className={textLink}
              >
                طلب {result.number}
              </Link>
            )}
            {result.status === "duplicate" && (
              <span className="text-xs text-muted">مثل سطر {result.first}</span>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

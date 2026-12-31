"use client";

import { type FilterValues, MOST_BULK } from "@dahab/shared";
import clsx from "clsx";
import { ClipboardList, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { FilePick } from "@/components/file-pick";
import { Button, Dialog, DialogEnd, TextArea } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { NUMBER_FILES, readNumbers } from "./numbers-file";
import { lookup, parseNumbers } from "./pasted-numbers";

interface Props {
  filters: FilterValues;
  selected: ReadonlySet<string>;
  loaded: ReadonlySet<string>;
  disabled: boolean;
  revision: number;
  onAdd: (numbers: string[]) => void;
}

export function PasteSelection(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        aria-haspopup="dialog"
        disabled={props.disabled}
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        <ClipboardList aria-hidden className="size-4.5" />
        الصق أرقام الشحنات
      </Button>
      {open && (
        <Dialog
          title="تحديد بالأرقام"
          description="نطابق الأرقام مع كل صفحات البحث. التحديد وحده لا يغيّر الشحنات."
          onClose={() => setOpen(false)}
        >
          <PasteForm
            {...props}
            onAdd={(numbers) => {
              props.onAdd(numbers);
              setOpen(false);
            }}
          />
        </Dialog>
      )}
    </>
  );
}

function PasteForm({ filters, selected, loaded, disabled, revision, onAdd }: Props) {
  const me = useMe();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<string[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = useRef<AbortController | null>(null);
  const { numbers, invalid, duplicates, error: limit } = parseNumbers(text);
  const existing = numbers.filter((n) => selected.has(n));
  const fresh = numbers.filter((n) => !selected.has(n));
  // biome-ignore lint/correctness/useExhaustiveDependencies: لا نطبّق جواب نسخة أقدم من القائمة أو النص.
  useLayoutEffect(() => {
    setAnswer(undefined);
    setError("");
    setBusy(false);
    return () => {
      current.current?.abort();
      current.current = null;
    };
  }, [text, revision, selected]);
  const canCheck = !disabled && !limit && fresh.length > 0 && !busy;
  async function check() {
    if (!canCheck || current.current) return;
    const task = new AbortController();
    current.current = task;
    setBusy(true);
    setError("");
    setAnswer(undefined);
    try {
      const result = await lookup(fresh, filters, me.id, task.signal);
      if (!task.signal.aborted) setAnswer(fresh.filter((n) => result.numbers.includes(n)));
    } catch (problem) {
      if (!task.signal.aborted)
        setError(problem instanceof Error ? problem.message : "تعذّر التحقق. أعد المحاولة.");
    } finally {
      if (!task.signal.aborted) {
        current.current = null;
        setBusy(false);
      }
    }
  }
  const [file, setFile] = useState<{ said: string; isBad: boolean }>();
  async function take(picked: File) {
    try {
      const found = await readNumbers(picked);
      const tooMany = parseNumbers(found.join("\n")).error;
      // مئات الأرقام في الحقل لا يراجعها أحد، فيبقى ما كتبه كما هو
      if (tooMany) throw new Error(tooMany);
      setText(found.join("\n"));
      setFile({ said: `أخذنا عمود الأرقام من «${picked.name}». راجعه ثم افحص`, isBad: false });
    } catch (problem) {
      const said = problem instanceof Error ? problem.message : "لم نستطع فتح الملف";
      setFile({ said, isBad: true });
    }
  }
  const total = selected.size + (answer?.length ?? 0);
  const extra = answer?.filter((n) => !loaded.has(n)).length ?? 0;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: الإفلات طريق ثانٍ، والزر بجانبه يفتح الملف نفسه.
    <div
      className="grid min-w-0 grid-cols-1 gap-3"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        const [dropped] = event.dataTransfer.files;
        // نص يُسحب إلى الحقل يبقى للمتصفح
        if (!dropped) return;
        event.preventDefault();
        void take(dropped);
      }}
    >
      <TextArea
        label="أرقام الشحنات"
        rows={5}
        value={text}
        dir="ltr"
        autoComplete="off"
        spellCheck={false}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        hint={
          <>
            افصل الأرقام بأسطر أو مسافات أو فواصل.
            <span className="hidden sm:inline">
              {" "}
              للفحص اضغط{" "}
              <bdi dir="ltr" className="whitespace-nowrap">
                Ctrl + Enter
              </bdi>
              .
            </span>
          </>
        }
        error={limit}
        onChange={(event) => setText(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void check();
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <FilePick
          label="خذها من ملف"
          name="ملف الأرقام"
          accept={NUMBER_FILES}
          onPick={(picked) => void take(picked)}
        />
        <p
          role={file?.isBad ? "alert" : undefined}
          className={clsx("min-w-0 flex-1 text-sm", file?.isBad ? "text-bad" : "text-muted")}
        >
          {file?.said ?? "Excel أو CSV، تختاره أو تسحبه إلى هنا. يُقرأ في جهازك ولا يُرفع."}
        </p>
      </div>
      <div role="status" aria-atomic="true" className="rounded-control bg-brand-tint p-3 text-sm">
        <b>
          التحديد الحالي: {selected.size} من {MOST_BULK}
        </b>
        {answer ? (
          <p>
            مطابقة جديدة: {answer.length} · منها خارج المعروض: {extra}
          </p>
        ) : (
          <p>{busy ? "جارٍ فحص الأرقام…" : `أرقام جديدة للفحص: ${fresh.length}`}</p>
        )}
      </div>
      {answer && <Group label="ستضاف إلى التحديد" values={answer} show />}
      {answer && (
        <Group
          label="غير متاحة ضمن النتائج"
          values={fresh.filter((n) => !answer.includes(n))}
          show
        />
      )}
      <Group label="محددة مسبقاً" values={existing} />
      <Group label="تكرارات متجاهلة" values={duplicates} />
      <Group label="غير صالحة" values={invalid} show />
      <DialogEnd>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
        {total > MOST_BULK && (
          <p role="alert" className="text-bad">
            المجموع {total}. احذف {total - MOST_BULK} من الأرقام المطابقة أو قلّل التحديد الحالي.
          </p>
        )}
        {!answer ? (
          <Button disabled={!canCheck} busy={busy} onClick={check}>
            افحص الأرقام
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={disabled || !answer.length || total > MOST_BULK}
              onClick={() => onAdd(answer)}
            >
              أضف إلى التحديد ({answer.length})
            </Button>
            <Button variant="quiet" disabled={!canCheck} onClick={check}>
              أعد الفحص
            </Button>
          </div>
        )}
      </DialogEnd>
    </div>
  );
}

function Group({
  label,
  values,
  show = false,
}: {
  label: string;
  values: string[];
  show?: boolean;
}) {
  if (!values.length) return null;
  return (
    <details open={show} className="rounded-control border border-line px-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">
        {label} ({values.length})
      </summary>
      <p dir="ltr" className="max-h-32 overflow-auto pb-3 text-start tabular-nums wrap-anywhere">
        {values.join(" · ")}
      </p>
    </details>
  );
}

export function OutsideSelection({
  numbers,
  disabled,
  remove,
}: {
  numbers: string[];
  disabled: boolean;
  remove: (number: string) => void;
}) {
  return (
    <details className="border-b border-line px-4">
      <summary className="cursor-pointer py-3 font-bold text-link">
        محددة خارج المعروض ({numbers.length}) · راجعها أو أزل منها
      </summary>
      <div className="flex max-h-48 flex-wrap gap-2 overflow-auto pb-3">
        {numbers.map((n) => (
          <Button
            key={n}
            variant="secondary"
            aria-label={`أزل ${n} من التحديد`}
            disabled={disabled}
            onClick={() => remove(n)}
            className="max-w-full"
          >
            <bdi dir="ltr" className="truncate">
              {n}
            </bdi>
            <X aria-hidden className="size-4 shrink-0" />
          </Button>
        ))}
      </div>
    </details>
  );
}

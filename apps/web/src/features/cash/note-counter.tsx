"use client";

import { type CountInput, NOTES, type NoteCounts, toLatinDigits, totalOf } from "@dahab/shared";
import { type LucideIcon, Minus, Plus } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { Button, DialogEnd, FormActions, FormError, fieldErrors, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { NOT_ANSWERED, OldSystemQuestion } from "./old-system-question";

type Written = Partial<Record<keyof NoteCounts, string>>;

/** لا نحذف الإشارة أو الفاصلة أو رقماً زائداً، لأن ذلك يغيّر قيمة العدّ. */
function parseCount(text: string): number | undefined {
  const digits = toLatinDigits(text);
  return /^\d{1,6}$/.test(digits) && Number(digits) <= MOST_NOTES ? Number(digits) : undefined;
}

/** الحد الأعلى لكل فئة في noteCounts */
const MOST_NOTES = 100_000;

/** لمن يعدّ بالضغط. من يكتب ينتقل بـ Tab بين الخانات، فلا يقف عندهما */
const Step = ({
  icon: Icon,
  label,
  isDisabled,
  onStep,
}: {
  icon: LucideIcon;
  label: string;
  isDisabled: boolean;
  onStep: () => void;
}) => (
  <button
    type="button"
    tabIndex={-1}
    aria-label={label}
    disabled={isDisabled}
    onClick={onStep}
    className="grid size-11 place-items-center rounded-control bg-brand-tint text-link disabled:opacity-40"
  >
    <Icon aria-hidden className="size-5" />
  </button>
);

/** Enter ينزل إلى الفئة التالية كآلة العدّ، ومن آخرها إلى زر التثبيت. لا يثبّت عدّاً لم يكتمل */
function toNextNote(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  const input = event.currentTarget;
  const inputs = [...(input.closest("[data-unsaved]")?.querySelectorAll("input") ?? [])];
  const next = inputs[inputs.indexOf(input) + 1];
  const around = input.closest("form, section");
  (next ?? around?.querySelector<HTMLButtonElement>("[data-confirm], [type=submit]"))?.focus();
  next?.select();
}

function NoteCounter({
  written,
  onChange,
}: {
  written: Written;
  onChange: (written: Written) => void;
}) {
  const prefix = useId();
  const write = (note: keyof NoteCounts, text: string) => onChange({ ...written, [note]: text });
  return (
    <div data-unsaved className="grid gap-1.5">
      <div
        aria-hidden
        className="hidden grid-cols-[minmax(3rem,1fr)_10.25rem_minmax(4.5rem,1fr)] gap-x-3 px-4 text-xs font-semibold text-muted sm:grid"
      >
        <span>الفئة (د.ع)</span>
        <span className="text-center">عدد الأوراق</span>
        <span className="text-end">المبلغ (د.ع)</span>
      </div>
      {NOTES.map((note, index) => {
        const value = written[`${note}`] ?? "";
        const count = parseCount(value);
        const invalid = value !== "" && count === undefined;
        const errorId = `${prefix}-${note}`;
        return (
          // على الهاتف لا يتسع السطر لثلاثة أعمدة، فينزل المبلغ تحت فئته
          <div
            key={note}
            data-counted={Boolean(count)}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-control border border-transparent bg-sand px-3 py-1.5 focus-within:border-link data-[counted=true]:bg-brand-tint/55 sm:grid-cols-[minmax(3rem,1fr)_auto_minmax(4.5rem,1fr)] sm:px-4"
          >
            <span className="tabular-nums sm:contents">
              <span className="block font-bold">{formatNumber(note)}</span>
              <span className="block text-muted max-sm:text-xs sm:order-last sm:text-end">
                {count ? formatNumber(count * note) : ""}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <Step
                icon={Minus}
                label={`انقص ورقة من فئة ${formatNumber(note)}`}
                isDisabled={!count}
                onStep={() => write(`${note}`, count && count > 1 ? String(count - 1) : "")}
              />
              <input
                inputMode="numeric"
                autoComplete="off"
                // biome-ignore lint/a11y/noAutofocus: العدّ عمل الشاشة الوحيد، ويبدأ من أول خانة
                autoFocus={index === 0}
                aria-label={`عدد فئة ${formatNumber(note)}`}
                value={value}
                dir="ltr"
                aria-invalid={invalid}
                aria-describedby={invalid ? errorId : undefined}
                onChange={(event) => write(`${note}`, event.target.value)}
                onKeyDown={toNextNote}
                className="h-11 w-20 rounded-control border border-control-line bg-field text-center text-base font-bold tabular-nums"
              />
              <Step
                icon={Plus}
                label={`زد ورقة من فئة ${formatNumber(note)}`}
                isDisabled={invalid || count === MOST_NOTES}
                onStep={() => write(`${note}`, String((count ?? 0) + 1))}
              />
            </span>
            {invalid && (
              <span
                id={errorId}
                role="alert"
                className="col-span-full pt-1 text-sm font-semibold text-bad sm:order-last"
              >
                اكتب عدد الأوراق من 0 إلى 100,000 دون فواصل أو إشارات.
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const Counted = ({ label = "المعدود", total }: { label?: string; total: number }) => (
  <p className="flex items-center justify-between gap-4 pt-1">
    <b>{label}</b>
    <span className="figure text-4xl">{formatNumber(total)}</span>
  </p>
);

/** إذا أخطأ في فئة واحدة لا نعرض مجموعاً جزئياً ولا نمرره للحفظ. */
export function useBanknotes() {
  const [written, setWritten] = useState<Written>({});
  const notes: NoteCounts = {};
  let invalid = false;
  for (const note of NOTES) {
    const value = written[`${note}`];
    if (!value) continue;
    const count = parseCount(value);
    if (count === undefined) invalid = true;
    else notes[`${note}`] = count;
  }
  const total = invalid ? undefined : totalOf(notes);
  const fields = (
    <>
      <NoteCounter written={written} onChange={setWritten} />
      {total === undefined ? (
        <p role="status" className="text-bad">
          صحّح عدد الأوراق قبل حساب المجموع.
        </p>
      ) : (
        <Counted total={total} />
      )}
    </>
  );
  return { notes: invalid ? undefined : notes, fields, total };
}

export function CountActions({
  save,
  invalid,
  onCancel,
}: {
  save: { error: Error | null; isPending: boolean };
  invalid: boolean;
  onCancel: () => void;
}) {
  if (!invalid) return <FormActions save={save} label="ثبّت العدّ" onCancel={onCancel} />;
  return (
    <DialogEnd>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          رجوع
        </Button>
        <Button type="submit" disabled>
          ثبّت العدّ
        </Button>
      </div>
    </DialogEnd>
  );
}

/** ما كُتب، وما يُسأل عنه معه في فرع يعمل بنظامين. input تبقى undefined حتى يكتمل */
export function useCount(error: Error | null, ofBox = true) {
  const me = useMe();
  const { notes, fields: counts, total } = useBanknotes();
  const [old, setOld] = useState(NOT_ANSWERED);
  const errors = fieldErrors(error);
  // من يعدّ من الإدارة العامة لا يُعرف فرعه هنا، فيخبره السيرفر
  const isAsked = (ofBox && me.isMoving) || errors.oldSystem !== undefined;
  const { isCounted, witnessName } = old;
  const isDone =
    notes !== undefined && Object.keys(notes).length > 0 && (!isAsked || isCounted !== undefined);
  const input: CountInput | undefined = isDone
    ? { notes, ...(isCounted !== undefined && { oldSystem: { isCounted, witnessName } }) }
    : undefined;
  const fields = (
    <>
      {counts}
      {isAsked && (
        <OldSystemQuestion
          answer={old}
          onChange={setOld}
          witnessError={errors["oldSystem.witnessName"]}
        />
      )}
    </>
  );
  return { input, fields, total };
}

/** عدّ النقد بالفئات. المطلوب لا يظهر هنا، فلا يُكتب ما يطابقه */
export function CountPanel({
  save,
  action = "ثبّت العدّ",
  onCancel,
  ofBox,
  children,
}: {
  save: { mutate: (input: CountInput) => void; isPending: boolean; error: Error | null };
  action?: string;
  onCancel?: (() => void) | undefined;
  /** false لمبلغ ينتقل وحده، فلا يُسأل معه عن نقد القديم */
  ofBox?: boolean;
  /** ما يُقال قبل العدّ */
  children?: ReactNode;
}) {
  const { input, fields, total } = useCount(save.error, ofBox);
  return (
    <WorkPanel
      actions={
        <>
          <Button
            data-confirm
            size="main"
            variant="gold"
            disabled={input === undefined}
            busy={save.isPending}
            onClick={() => input && save.mutate(input)}
          >
            {total !== undefined && total > 0 ? `${action}: ${formatNumber(total)}` : action}
          </Button>
          {onCancel && (
            <Button size="main" variant="secondary" onClick={onCancel}>
              رجوع
            </Button>
          )}
        </>
      }
    >
      {children}
      {fields}
      <FormError error={save.error} />
    </WorkPanel>
  );
}

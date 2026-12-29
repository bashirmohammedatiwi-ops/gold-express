"use client";

import { type CountInput, NOTES, type NoteCounts, toLatinDigits, totalOf } from "@dahab/shared";
import { type LucideIcon, Minus, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button, FormError, fieldErrors, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { NOT_ANSWERED, OldSystemQuestion } from "./old-system-question";

const digits = (text: string): string => toLatinDigits(text).replace(/\D/g, "").slice(0, 5);

/** خمس خانات تكفي أي صندوق */
const MOST_NOTES = 99_999;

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

export function NoteCounter({
  notes,
  onChange,
}: {
  notes: NoteCounts;
  onChange: (notes: NoteCounts) => void;
}) {
  const write = (note: keyof NoteCounts, text: string) => {
    const { [note]: _, ...others } = notes;
    onChange(text === "" ? others : { ...others, [note]: Number(text) });
  };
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
        const count = notes[`${note}`];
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
                value={count ?? ""}
                onChange={(event) => write(`${note}`, digits(event.target.value))}
                className="h-11 w-16 rounded-control border border-control-line bg-field text-center text-base font-bold tabular-nums"
              />
              <Step
                icon={Plus}
                label={`زد ورقة من فئة ${formatNumber(note)}`}
                isDisabled={count === MOST_NOTES}
                onStep={() => write(`${note}`, String((count ?? 0) + 1))}
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const Counted = ({ label = "المعدود", total }: { label?: string; total: number }) => (
  <p className="flex items-center justify-between gap-4 pt-1">
    <b>{label}</b>
    <span className="figure text-4xl">{formatNumber(total)}</span>
  </p>
);

/** ما كُتب، وما يُسأل عنه معه في فرع يعمل بنظامين. input تبقى undefined حتى يكتمل */
export function useCount(error: Error | null, ofBox = true) {
  const me = useMe();
  const [notes, setNotes] = useState<NoteCounts>({});
  const [old, setOld] = useState(NOT_ANSWERED);
  const errors = fieldErrors(error);
  // من يعدّ من الإدارة العامة لا يُعرف فرعه هنا، فيخبره السيرفر
  const isAsked = (ofBox && me.isMoving) || errors.oldSystem !== undefined;
  const { isCounted, witnessName } = old;
  const isDone = Object.keys(notes).length > 0 && (!isAsked || isCounted !== undefined);
  const input: CountInput | undefined = isDone
    ? { notes, ...(isCounted !== undefined && { oldSystem: { isCounted, witnessName } }) }
    : undefined;
  const fields = (
    <>
      <NoteCounter notes={notes} onChange={setNotes} />
      <Counted total={totalOf(notes)} />
      {isAsked && (
        <OldSystemQuestion
          answer={old}
          onChange={setOld}
          witnessError={errors["oldSystem.witnessName"]}
        />
      )}
    </>
  );
  return { input, fields, total: totalOf(notes) };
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
            size="main"
            variant="gold"
            disabled={input === undefined}
            busy={save.isPending}
            onClick={() => input && save.mutate(input)}
          >
            {total > 0 ? `${action}: ${formatNumber(total)}` : action}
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

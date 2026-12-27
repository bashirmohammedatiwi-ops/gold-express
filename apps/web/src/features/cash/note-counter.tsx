"use client";

import { type CountInput, NOTES, type NoteCounts, totalOf } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { Button, FormError, fieldErrors, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { NOT_ANSWERED, OldSystemQuestion } from "./old-system-question";

const digits = (text: string): string => text.replace(/\D/g, "").slice(0, 5);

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
    <div className="grid gap-1.5">
      {NOTES.map((note, index) => {
        const count = notes[`${note}`];
        return (
          <label
            key={note}
            className="grid grid-cols-[minmax(4rem,1fr)_6.5rem_minmax(5.5rem,2fr)] items-center gap-3"
          >
            <span className="font-bold tabular-nums">{formatNumber(note)}</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              // biome-ignore lint/a11y/noAutofocus: العدّ عمل الشاشة الوحيد، ويبدأ من أول خانة
              autoFocus={index === 0}
              aria-label={`عدد فئة ${formatNumber(note)}`}
              value={count ?? ""}
              onChange={(event) => write(`${note}`, digits(event.target.value))}
              className="h-11.5 w-full rounded-control border border-control-line bg-field text-center text-base tabular-nums"
            />
            <span className="text-muted tabular-nums">
              {count ? formatNumber(count * note) : ""}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export const Counted = ({ label = "المعدود", total }: { label?: string; total: number }) => (
  <p className="flex items-center justify-between gap-4 border-t-2 border-ink pt-3">
    <b>{label}</b>
    <span className="figure text-3xl">{formatNumber(total)}</span>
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
  return { input, fields };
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
  const { input, fields } = useCount(save.error, ofBox);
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
            {action}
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

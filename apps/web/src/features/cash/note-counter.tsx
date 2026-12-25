"use client";

import { NOTES, type NoteCounts, totalOf } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { Button, FormError, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";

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

/** عدّ النقد بالفئات. المطلوب لا يظهر هنا، فلا يُكتب ما يطابقه */
export function CountPanel({
  save,
  action = "ثبّت العدّ",
  onCancel,
  children,
}: {
  save: { mutate: (notes: NoteCounts) => void; isPending: boolean; error: Error | null };
  action?: string;
  onCancel?: (() => void) | undefined;
  /** ما يُقال قبل العدّ */
  children?: ReactNode;
}) {
  const [notes, setNotes] = useState<NoteCounts>({});
  return (
    <WorkPanel
      actions={
        <>
          <Button
            size="main"
            variant="gold"
            disabled={Object.keys(notes).length === 0}
            busy={save.isPending}
            onClick={() => save.mutate(notes)}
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
      <NoteCounter notes={notes} onChange={setNotes} />
      <Counted total={totalOf(notes)} />
      <FormError error={save.error} />
    </WorkPanel>
  );
}

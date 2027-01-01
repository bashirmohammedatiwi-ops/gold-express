"use client";

import { LABEL_PAPERS, type LabelPaper } from "@dahab/shared";
import { Barcode, QrCode } from "lucide-react";
import { useSyncExternalStore } from "react";

const PAPERS = {
  label: { name: "10×15 سم", about: "طولي" },
  square: { name: "10×10 سم", about: "مربّع" },
  a4: { name: "ورق A4", about: "أربعة تُقصّ" },
} satisfies Record<LabelPaper, object>;
const KEY = "label-paper";
const CHANGED = "label-paper-changed";

function paperOf(value: string | null): LabelPaper {
  return LABEL_PAPERS.find((paper) => paper === value) ?? "label";
}

let temporary: LabelPaper | undefined;

function readPaper(): LabelPaper {
  if (temporary) return temporary;
  try {
    return paperOf(localStorage.getItem(KEY));
  } catch {
    return "label";
  }
}

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
}

function choosePaper(paper: LabelPaper) {
  try {
    localStorage.setItem(KEY, paper);
    temporary = undefined;
  } catch {
    // تظل الطباعة متاحة في المتصفحات التي تمنع الحفظ.
    temporary = paper;
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** ورق الطابعة على هذا الجهاز واحد في طباعة الشحنة وطرودها ودفعاتها. */
export function useLabelPaper(): LabelPaper {
  return useSyncExternalStore(subscribe, readPaper, () => "label");
}

const OneLabel = ({ isSquare }: { isSquare: boolean }) => (
  <span
    className={`grid w-10 place-items-center rounded border border-link bg-panel text-link ${isSquare ? "h-10" : "h-15"}`}
  >
    <QrCode className="size-5" />
    <Barcode className="h-3 w-7" preserveAspectRatio="none" />
  </span>
);

/** أربعة ملصقات وخطا القص بينها */
const Sheet = () => (
  <span className="grid h-15 w-11 grid-cols-2 rounded border border-link bg-panel text-link *:grid *:place-items-center *:border-dashed *:border-link/50 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-e">
    {["1", "2", "3", "4"].map((place) => (
      <span key={place}>
        <QrCode className="size-3.5" />
      </span>
    ))}
  </span>
);

export function LabelSizeSelect({ paper }: { paper: LabelPaper }) {
  return (
    <select
      data-instant
      aria-label="ورق الملصقات"
      title="ورق الملصقات"
      className="h-11 shrink-0 cursor-pointer rounded-control border border-line bg-panel px-1 text-sm font-bold text-ink tabular-nums"
      value={paper}
      onChange={(event) => choosePaper(paperOf(event.target.value))}
    >
      {LABEL_PAPERS.map((size) => (
        <option key={size} value={size}>
          {PAPERS[size].name}
        </option>
      ))}
    </select>
  );
}

export function LabelSizeCards({ paper }: { paper: LabelPaper }) {
  return (
    <fieldset data-instant className="grid grid-cols-3 gap-2">
      <legend className="mb-2 font-semibold">على أي ورق تطبع؟</legend>
      {LABEL_PAPERS.map((size) => (
        <label
          key={size}
          className="relative grid cursor-pointer justify-items-center gap-1 rounded-control border border-line bg-sand px-1 py-3 text-center has-checked:border-brand has-checked:bg-brand-tint"
        >
          <input
            type="radio"
            name="paper"
            checked={size === paper}
            onChange={() => choosePaper(size)}
            value={size}
            className="absolute start-2 top-2 size-5 accent-brand"
          />
          <span aria-hidden className="flex h-16 items-center">
            {size === "a4" ? <Sheet /> : <OneLabel isSquare={size === "square"} />}
          </span>
          <span className="font-bold tabular-nums sm:text-lg">{PAPERS[size].name}</span>
          <span className="text-sm text-muted">{PAPERS[size].about}</span>
        </label>
      ))}
    </fieldset>
  );
}

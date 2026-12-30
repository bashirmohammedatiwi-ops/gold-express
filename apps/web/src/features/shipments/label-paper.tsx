"use client";

import { LABEL_PAPERS, type LabelPaper } from "@dahab/shared";
import { Barcode, QrCode } from "lucide-react";
import { useSyncExternalStore } from "react";

const SIZE = { label: "10×15", square: "10×10" } satisfies Record<LabelPaper, string>;
const KEY = "label-paper";
const CHANGED = "label-paper-changed";

function paperOf(value: string | null): LabelPaper {
  // يشمل الاختيار القديم للورق العادي وأي قيمة غير معروفة.
  return value === "square" ? "square" : "label";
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

/** مقاس الطابعة على هذا الجهاز واحد في طباعة الشحنة وطرودها ودفعاتها. */
export function useLabelPaper(): LabelPaper {
  return useSyncExternalStore(subscribe, readPaper, () => "label");
}

export function LabelSizeSelect({ paper }: { paper: LabelPaper }) {
  return (
    <select
      data-instant
      aria-label="مقاس الملصق بالسنتيمتر"
      title="مقاس الملصق بالسنتيمتر"
      dir="ltr"
      className="h-11 shrink-0 cursor-pointer rounded-control border border-line bg-panel px-1 text-sm font-bold text-ink tabular-nums"
      value={paper}
      onChange={(event) => choosePaper(paperOf(event.target.value))}
    >
      {LABEL_PAPERS.map((size) => (
        <option key={size} value={size}>
          {SIZE[size]} سم
        </option>
      ))}
    </select>
  );
}

export function LabelSizeCards({ paper }: { paper: LabelPaper }) {
  return (
    <fieldset data-instant className="grid grid-cols-2 gap-2">
      <legend className="mb-2 font-semibold">مقاس الملصق</legend>
      {LABEL_PAPERS.map((size) => (
        <label
          key={size}
          className="relative grid cursor-pointer justify-items-center gap-1 rounded-control border border-line bg-sand p-3 has-checked:border-brand has-checked:bg-brand-tint"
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
            <span
              className={`grid w-10 place-items-center rounded border border-link bg-panel text-link ${size === "square" ? "h-10" : "h-15"}`}
            >
              <QrCode className="size-5" />
              <Barcode className="h-3 w-7" preserveAspectRatio="none" />
            </span>
          </span>
          <span className="text-lg font-bold tabular-nums">
            <bdi dir="ltr">{SIZE[size]}</bdi> سم
          </span>
          <span className="text-sm text-muted">{size === "square" ? "مربّع" : "طولي"}</span>
        </label>
      ))}
    </fieldset>
  );
}

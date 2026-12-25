"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import { RequestError } from "@/lib/api";
import { Button } from "./button";

const TONES = {
  neutral: "bg-sand text-muted",
  brand: "bg-brand-tint text-link",
  good: "bg-good-wash text-good",
  warn: "bg-gold-wash text-gold-text",
  bad: "bg-bad-wash text-bad",
  return: "bg-return-wash text-return",
};

export type Tone = keyof typeof TONES;

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-pill px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <div
      role={tone === "bad" ? "alert" : undefined}
      className={clsx("rounded-control px-4 py-3", TONES[tone])}
    >
      {children}
    </div>
  );
}

/** يعرض رسالة الخطأ العامة فقط. أخطاء الحقول تظهر تحت حقولها */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof RequestError && Object.keys(error.fields).length > 0) return null;
  return <Notice tone="bad">{error instanceof Error ? error.message : "حدث خطأ"}</Notice>;
}

export const fieldErrors = (error: unknown): Record<string, string> =>
  error instanceof RequestError ? error.fields : {};

/** حالات التحميل والخطأ والفراغ لكل قائمة */
export function ListState({
  query,
  empty,
  emptyText,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  empty: boolean;
  emptyText: string;
}) {
  if (query.error) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-12 text-sm">
        <p role="alert">{query.error.message}</p>
        <Button variant="secondary" onClick={() => query.refetch()}>
          حاول مرة ثانية
        </Button>
      </div>
    );
  }
  if (query.isPending) {
    return <p className="px-4 py-12 text-center text-sm text-muted">جارٍ التحميل…</p>;
  }
  return empty ? <p className="px-4 py-12 text-center text-sm text-muted">{emptyText}</p> : null;
}

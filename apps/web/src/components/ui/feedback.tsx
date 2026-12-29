"use client";

import clsx from "clsx";
import { Inbox, LockKeyhole, type LucideIcon, SearchX, TriangleAlert, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { isOffline, RequestError } from "@/lib/api";
import { Button } from "./button";
import { IconTile } from "./rows";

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

/** قلب بطاقة ليس فيها ما يُعرض: ماذا حدث، وماذا يفعل من يقرؤها */
export function StateNote({
  icon: Icon,
  title,
  detail,
  isAlert = false,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  detail?: ReactNode;
  isAlert?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      role={isAlert ? "alert" : undefined}
      className="flex flex-col items-center gap-3 px-5 py-7 text-center"
    >
      <IconTile icon={Icon} tone={isAlert ? "bad" : "brand"} />
      <div className="max-w-md">
        <p className={detail || isAlert ? "font-semibold" : "text-muted"}>{title}</p>
        {detail && <p className="text-muted">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

/** ليست من عمله. لا زر «حاول» لها، فالجواب نفسه في كل مرة */
export const NotAllowed = ({
  title,
  detail = "إذا كانت من عملك فاطلبها من مديرك، وهو يضيفها إلى دورك.",
  children,
}: {
  title: ReactNode;
  /** ممن يطلبها */
  detail?: string;
  children?: ReactNode;
}) => (
  <StateNote icon={LockKeyhole} title={title} detail={detail}>
    {children}
  </StateNote>
);

function Failure({ error, onRetry }: { error: Error; onRetry: () => unknown }) {
  const status = error instanceof RequestError ? error.status : undefined;
  if (status === 403) return <NotAllowed title={error.message} />;
  if (status === 404) return <StateNote icon={SearchX} title={error.message} />;
  return (
    <StateNote icon={isOffline(error) ? WifiOff : TriangleAlert} title={error.message} isAlert>
      <Button variant="secondary" onClick={onRetry}>
        حاول مرة ثانية
      </Button>
    </StateNote>
  );
}

const WAITING_ROWS = ["w-2/3", "w-1/2", "w-3/5"];
const Waiting = () => (
  <div role="status" className="flex animate-pulse flex-col gap-4 p-5 motion-reduce:animate-none">
    <span className="sr-only">جارٍ التحميل…</span>
    {WAITING_ROWS.map((width) => (
      <span key={width} aria-hidden className="flex items-center gap-3.5">
        <span className="size-9 shrink-0 rounded-control bg-sand" />
        <span className={clsx("h-4 rounded-pill bg-sand", width)} />
      </span>
    ))}
  </div>
);

/** التحميل، والفراغ، وعدم الصلاحية، وانقطاع الشبكة: أربعة أشياء مختلفة في كل قائمة */
export function ListState({
  query: { data, error, isPending, refetch },
  empty,
  emptyText,
}: {
  query: { data?: unknown; isPending: boolean; error: Error | null; refetch: () => unknown };
  empty: boolean;
  emptyText: string;
}) {
  if (error) {
    // ما حُمّل قبل الانقطاع يبقى أمامه، وشريط الاتصال فوقه يقول إنه قديم
    const isStillShown = isOffline(error) && data !== undefined && !empty;
    return isStillShown ? null : <Failure error={error} onRetry={refetch} />;
  }
  if (isPending) return <Waiting />;
  return empty ? <StateNote icon={Inbox} title={emptyText} /> : null;
}

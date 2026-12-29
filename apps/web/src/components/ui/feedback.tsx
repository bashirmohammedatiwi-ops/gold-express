"use client";

import clsx from "clsx";
import { Inbox, LockKeyhole, type LucideIcon, TriangleAlert, WifiOff } from "lucide-react";
import type { ReactNode } from "react";
import { RequestError } from "@/lib/api";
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
        <p className={isAlert ? "font-semibold" : "text-muted"}>{title}</p>
        {detail && <p className="text-muted">{detail}</p>}
      </div>
      {children}
    </div>
  );
}

/** بلا اتصال، أو بلا صلاحية، أو خطأ آخر. ثلاثة أشياء مختلفة، ولكل واحد ما يُفعل بعده */
function Failure({ error, onRetry }: { error: Error; onRetry: () => unknown }) {
  const { code, status } =
    error instanceof RequestError ? error : { code: "unknown", status: undefined };
  if (status === 403) {
    return (
      <StateNote
        icon={LockKeyhole}
        title={error.message}
        detail="إذا كانت من عملك فاطلبها من مديرك، وهو يضيفها إلى دورك."
      />
    );
  }
  const isOffline = code === "offline";
  return (
    <StateNote icon={isOffline ? WifiOff : TriangleAlert} title={error.message} isAlert>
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

/** حالات التحميل والخطأ والفراغ لكل قائمة */
export function ListState({
  query,
  empty,
  emptyText,
  children,
}: {
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
  empty: boolean;
  emptyText: string;
  /** أول خطوة لمن لا شيء عنده بعد */
  children?: ReactNode;
}) {
  if (query.error) return <Failure error={query.error} onRetry={query.refetch} />;
  if (query.isPending) return <Waiting />;
  if (!empty) return null;
  return (
    <StateNote icon={Inbox} title={emptyText}>
      {children}
    </StateNote>
  );
}

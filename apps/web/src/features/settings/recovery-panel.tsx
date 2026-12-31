"use client";

import {
  can,
  type RecoveryCheck,
  type RecoveryStatus,
  SYSTEM_PERMISSION,
  type SystemRecovery,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Archive, DatabaseBackup, History, type LucideIcon, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, Button, Notice, Panel, PanelTitle, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { meQuery } from "@/lib/queries";

const states: Record<RecoveryStatus, [string, Tone]> = {
  current: ["ضمن المهلة", "good"],
  training: ["نسخة تدريب", "neutral"],
  not_enabled: ["غير مفعّل", "neutral"],
  never: ["لا نجاح مسجّل", "warn"],
  overdue: ["متأخر", "bad"],
  failed: ["تعطّل", "bad"],
  clock_skew: ["توقيت غير متّسق", "warn"],
};

const checks = [
  {
    key: "backup",
    label: "النسخ الاحتياطي",
    icon: DatabaseBackup,
    action: "اطلب من مسؤول الخادم فحص النسخة الاحتياطية.",
  },
  {
    key: "archive",
    failureLabel: "آخر فشل للأرشفة",
    label: "أرشفة التغييرات",
    icon: Archive,
    action: "أبلغ مسؤول الخادم فوراً للتحقق من وصول التغييرات.",
  },
  {
    key: "restoreTest",
    label: "تجربة الاستعادة",
    icon: History,
    action: "اطلب من مسؤول الخادم تجربة استعادة النسخة.",
  },
] as const;

/** ما جاء إليه الموظف أولاً، ثم حالة النسخ. وما تعطّل منها يسبق الكل بسطر واحد، فلا يختفي أسفل الشاشة */
export function WithRecovery({ children }: { children: ReactNode }) {
  const auth = useQuery(meQuery);
  const me = auth.data?.user;
  if (!auth.isSuccess || !me || me.scope !== "company" || !can(me, SYSTEM_PERMISSION))
    return children;
  return (
    <Recovery userId={me.id} coverId={auth.data.cover?.id}>
      {children}
    </Recovery>
  );
}

const inTrouble = (data: SystemRecovery) =>
  checks.flatMap(({ key, label }) => {
    const [caption, tone] = states[data[key].status];
    return tone === "bad" || tone === "warn" ? [{ text: `${label}: ${caption}`, tone }] : [];
  });

function Recovery({
  userId,
  coverId,
  children,
}: {
  userId: string;
  coverId: number | undefined;
  children: ReactNode;
}) {
  const query = useQuery({
    queryKey: ["system-recovery", userId, coverId],
    queryFn: ({ signal }) =>
      api<SystemRecovery>("/system/recovery", { signal, expectedUserId: userId }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchInterval: 60_000,
  });
  const busy = query.isFetching;
  // لا نستبقي حالة ناجحة بعد تعذّر التحديث، ولا نعرض رسائل بنية الخادم.
  const fresh =
    query.isSuccess &&
    query.isFetchedAfterMount &&
    !busy &&
    !query.isPaused &&
    !query.isPlaceholderData;
  const trouble = query.isError
    ? [{ text: "تعذّر التحقق من حالة النسخ", tone: "bad" as const }]
    : query.data
      ? inTrouble(query.data)
      : [];
  return (
    <>
      {trouble.length > 0 && (
        <Notice tone={trouble.some(({ tone }) => tone === "bad") ? "bad" : "warn"}>
          <a href="#system-recovery" className="font-semibold underline underline-offset-4">
            {trouble.map(({ text }) => text).join("، ")}
          </a>
        </Notice>
      )}
      {children}
      <Panel id="system-recovery">
        <PanelTitle
          aside={
            <Button
              variant="secondary"
              aria-label="تحديث حالة النسخ"
              className="max-sm:size-11 max-sm:px-0!"
              disabled={busy || query.isPaused}
              onClick={() => void query.refetch({ cancelRefetch: false })}
            >
              <RefreshCw aria-hidden className="size-4" />
              <span className="max-sm:sr-only">تحديث</span>
            </Button>
          }
        >
          النسخ الاحتياطي والاستعادة
        </PanelTitle>
        <div className="px-5 pb-4" aria-live="polite" aria-busy={busy}>
          {fresh ? (
            <Snapshot data={query.data} />
          ) : query.isPaused ? (
            <p className="text-muted">بانتظار الاتصال لمعرفة حالة النسخ.</p>
          ) : !busy && query.isError ? (
            <p role="alert" className="text-bad">
              تعذّر التحقق من حالة النسخ. أعد التحديث أو راجع مسؤول الخادم.
            </p>
          ) : (
            <p className="text-muted">نتحقق من حالة النسخ…</p>
          )}
        </div>
      </Panel>
    </>
  );
}

function Snapshot({ data }: { data: SystemRecovery }) {
  return (
    <>
      <p className="mb-3 text-xs text-muted">
        وقت الفحص بتوقيت بغداد ·{" "}
        <time dateTime={data.checkedAt}>{formatDateTime(data.checkedAt)}</time>
      </p>
      <ul className="grid gap-2 lg:grid-cols-3">
        {checks.map(({ key, ...props }) => (
          <Check key={key} {...props} result={data[key]} />
        ))}
      </ul>
    </>
  );
}

function duration(minutes: number) {
  if (minutes % 1440 === 0) return `${formatNumber(minutes / 1440)} يوماً`;
  if (minutes % 60 === 0) return `${formatNumber(minutes / 60)} ساعة`;
  return `${formatNumber(minutes)} دقيقة`;
}

function Check({
  label,
  icon: Icon,
  action,
  result,
  failureLabel = "التعطّل منذ",
}: {
  failureLabel?: string;
  label: string;
  icon: LucideIcon;
  action: string;
  result: RecoveryCheck;
}) {
  const { status, okAt, failingSince, maxAgeMinutes } = result;
  const [caption, tone] = states[status];
  const monitored = status !== "training" && status !== "not_enabled";
  return (
    <li className="min-w-0 space-y-1.5 rounded-control border border-line p-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h3 className="flex items-center gap-2 font-bold">
          <Icon aria-hidden className="size-4 text-link" />
          {label}
        </h3>
        <Badge tone={tone}>{caption}</Badge>
      </div>
      {monitored && (
        <div className="text-xs leading-5 text-muted">
          {okAt && (
            <p>
              آخر نجاح · <time dateTime={okAt}>{formatDateTime(okAt)}</time>
            </p>
          )}
          {status === "failed" && failingSince && (
            <p>
              {failureLabel} <time dateTime={failingSince}>{formatDateTime(failingSince)}</time>
            </p>
          )}
          <p>مهلة التنبيه · {duration(maxAgeMinutes)}</p>
        </div>
      )}
      {status !== "current" && (
        <p className="text-sm">
          {status === "training"
            ? "لا تُقاس الجاهزية في التدريب."
            : status === "not_enabled"
              ? "راجع إعداد الخدمة مع مسؤول الخادم."
              : status === "clock_skew"
                ? "اطلب التحقق من ساعة الخادم قبل اعتماد الوقت."
                : action}
        </p>
      )}
    </li>
  );
}

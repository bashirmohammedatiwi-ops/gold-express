"use client";

import {
  formatShare,
  isoDayOf,
  outcomeOf,
  SCAN_KIND_LABELS,
  SCAN_OUTCOME_LABELS,
  type ScanRow,
  scanSuccess,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, ScanBarcode, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink, Headline, ListState, Panel } from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { lookOf } from "@/features/scan/scan-result";
import { isOffline, RequestError } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { liveScansQuery } from "@/lib/live-scans";
import { useAwakeScreen } from "@/lib/use-awake-screen";
import { scanRefusalsQuery } from "@/lib/work-queries";
import { useMonitorSound } from "./use-monitor-sound";
import { useScanAccess } from "./use-scan-access";

const COUNTS_EVERY = 10_000;
const IN_SIGHT = 4;
const SOUNDS = {
  on: { label: "الصوت يعمل", icon: Volume2 },
  muted: { label: "الصوت مكتوم", icon: VolumeX },
  blocked: { label: "شغّل الصوت", icon: VolumeX },
};
const whoAndWhat = ({ actorName, kind, subject }: ScanRow): string =>
  [actorName, SCAN_KIND_LABELS[kind], subject].filter(Boolean).join("، ");

/** شاشة كبيرة في المخزن: كل مسحة في الفرع لحظة حدوثها، بلونها وعلامتها وصوتها */
const denied = (error: Error | null) =>
  error instanceof RequestError &&
  ([401, 403, 404].includes(error.status) || error.code === "work_changed");

export function LiveMonitor({ branch }: { branch: WorkBranch }) {
  const { scope, allowed } = useScanAccess();
  const [attempt, retry] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [day, setDay] = useState(() => isoDayOf(new Date()));
  useEffect(() => {
    const refresh = () => setDay(isoDayOf(new Date()));
    const timer = setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  if (!allowed) return <p role="alert">لا تملك صلاحية متابعة المسح</p>;
  if (stopped)
    return (
      <main className="grid min-h-dvh place-content-center gap-4 p-6">
        <p role="alert">تعذّر تأكيد صلاحية متابعة هذا الفرع. أُخفيت المسحات.</p>
        <Button
          onClick={() => {
            retry((n) => n + 1);
            setStopped(false);
          }}
        >
          أعد التحقق
        </Button>
        <ButtonLink href="/scans" prefetch={false}>
          رجوع إلى سجل فحص الباركود
        </ButtonLink>
      </main>
    );
  return (
    <Monitor
      stop={setStopped}
      key={JSON.stringify([scope, branch.id, day])}
      branch={branch}
      scope={JSON.stringify([scope, attempt])}
      day={day}
    />
  );
}

function Monitor({
  branch: { id, name, back },
  stop,
  scope,
  day,
}: {
  branch: WorkBranch;
  stop: (value: boolean) => void;
  scope: string;
  day: string;
}) {
  useAwakeScreen();
  const query = useQuery({ ...liveScansQuery(id, scope, day), gcTime: 0 });
  const base = scanRefusalsQuery({ branchId: id, from: day, to: day });
  const counts = useQuery({
    ...base,
    queryKey: [...base.queryKey, "live", scope],
    refetchInterval: COUNTS_EVERY,
    refetchIntervalInBackground: true,
    gcTime: 0,
    retry: false,
  });
  const blocked = denied(query.error) || denied(counts.error);
  useEffect(() => {
    if (blocked) stop(true);
  }, [blocked, stop]);
  const scans = blocked ? undefined : query.data;
  const today = counts.isSuccess && !blocked ? counts.data : undefined;
  // طلب العدادات الأول يتزامن مع السجل. نحدّثه مجدداً عند وصول مسحة لاحقة فقط.
  const lastId = scans?.[0]?.id;
  const seen = useRef<number | null | undefined>(undefined);
  const recount = counts.refetch;
  useEffect(() => {
    if (!scans) return;
    if (seen.current !== undefined && lastId !== undefined && seen.current !== lastId)
      void recount({ cancelRefetch: false });
    seen.current = lastId ?? null;
  }, [scans, lastId, recount]);
  const { sound, toggle } = useMonitorSound(scans);
  const { label, icon: SoundIcon } = SOUNDS[sound];
  const [last, ...earlier] = scans ?? [];
  // آخر رفض وحده، وما دام يُرى في القائمة لا يُعاد
  const refusedAt = earlier.findIndex(({ reason }) => outcomeOf(reason) === "refused");
  const lastRefused = refusedAt < IN_SIGHT ? undefined : earlier[refusedAt];
  return (
    <main className="flex min-h-dvh flex-col gap-4 bg-hero on-blue p-4 lg:h-dvh lg:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <ButtonLink
          prefetch={false}
          href={back?.href ?? "/scans"}
          aria-label={back?.label ?? "رجوع إلى سجل فحص الباركود"}
        >
          <ArrowRight aria-hidden className="size-5" />
        </ButtonLink>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl leading-snug max-sm:text-xl">المسح الآن</h1>
          <p className="text-on-brand-muted">{name}</p>
        </div>
        <Button
          variant={sound === "blocked" ? "gold" : "secondary"}
          aria-pressed={sound === "on"}
          onClick={toggle}
        >
          <SoundIcon aria-hidden className="size-5" />
          {label}
        </Button>
      </header>
      {/* انقطاع الشبكة يقوله الشريط فوق كل شاشة */}
      {query.error && scans && !isOffline(query.error) && (
        <p role="alert" className="rounded-control bg-gold px-5 py-2.5 text-on-gold">
          لم تصل المسحات الجديدة. هذه آخر ما وصل، والشاشة تحاول وحدها.
        </p>
      )}
      {counts.isError && !blocked && !isOffline(counts.error) && (
        <p role="alert">تعذّر تحديث أعداد اليوم. ستُعاد المحاولة تلقائياً.</p>
      )}
      {blocked ? (
        <p role="alert">تعذّر تأكيد صلاحية متابعة هذا الفرع. أُخفيت المسحات.</p>
      ) : last ? (
        <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="flex min-h-0 flex-col gap-4">
            <LastScan scan={last} />
            {lastRefused && (
              <section className="flex flex-col gap-2">
                <h2 className="text-base text-on-brand-muted">آخر ما رُفض</h2>
                <ScanLine scan={lastRefused} />
              </section>
            )}
            {today && (
              <Headline
                value={formatNumber(today.outcomes.accepted)}
                label="قُبلت اليوم"
                figures={[
                  {
                    label: SCAN_OUTCOME_LABELS.refused,
                    value: formatNumber(today.outcomes.refused),
                    isAlert: today.outcomes.refused > 0,
                  },
                  { label: "نسبة النجاح", value: formatShare(scanSuccess(today.outcomes)) },
                ]}
              />
            )}
          </div>
          <section className="flex min-h-0 flex-col gap-2">
            <h2 className="text-base text-on-brand-muted">قبلها</h2>
            <ol className="flex min-h-0 flex-col gap-2 overflow-y-auto">
              {earlier.map((scan) => (
                <li key={scan.id}>
                  <ScanLine scan={scan} />
                </li>
              ))}
            </ol>
          </section>
        </div>
      ) : (
        <div className="grid flex-1 place-content-center justify-items-center gap-4 text-center">
          <ScanBarcode aria-hidden className="size-24" />
          {query.isSuccess ? (
            <p className="text-xl">لا مسحات اليوم بعد. كل مسحة في الفرع تظهر هنا لحظة حدوثها.</p>
          ) : (
            <Panel className="px-6">
              <ListState query={query} empty={false} emptyText="" />
            </Panel>
          )}
        </div>
      )}
    </main>
  );
}

function LastScan({ scan }: { scan: ScanRow }) {
  const { surface, icon: Icon } = lookOf(scan);
  return (
    <section
      role="status"
      className={clsx(
        "flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-panel px-5 py-8 text-center",
        surface,
      )}
    >
      <Icon aria-hidden className="size-20 lg:size-28" strokeWidth={3} />
      <p className="figure text-5xl lg:text-7xl">{SCAN_OUTCOME_LABELS[outcomeOf(scan.reason)]}</p>
      <p dir="ltr" className="figure text-3xl break-all tabular-nums lg:text-5xl">
        {scan.code}
      </p>
      <p className="text-xl lg:text-2xl">{scan.place?.name ?? scan.message}</p>
      <p className="lg:text-lg">
        {whoAndWhat(scan)}، {formatMoment(scan.at)}
      </p>
    </section>
  );
}

function ScanLine({ scan }: { scan: ScanRow }) {
  const { surface, icon: Icon } = lookOf(scan);
  const outcome = outcomeOf(scan.reason);
  return (
    <div className={clsx("flex items-start gap-3 rounded-control px-3.5 py-2.5", surface)}>
      <Icon aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={3} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <bdi dir="ltr" className="font-bold break-all tabular-nums xl:text-xl">
            {scan.code}
          </bdi>
          <span className="text-sm">{formatMoment(scan.at)}</span>
        </p>
        <p className="text-sm xl:text-base">
          <b>{SCAN_OUTCOME_LABELS[outcome]}</b>
          {outcome === "accepted" ? scan.place && `: ${scan.place.name}` : `: ${scan.message}`}
        </p>
        <p className="text-sm opacity-85 xl:text-base">{whoAndWhat(scan)}</p>
      </div>
    </div>
  );
}

"use client";

import {
  can,
  outcomeOf,
  placeKey,
  SCAN_KIND_LABELS,
  SCAN_OUTCOME_LABELS,
  SCAN_OUTCOMES,
  type ScanOutcome,
  type ScanSession,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use, useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  Headline,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { ScanResult } from "@/features/scans/scan-table";
import { useScanAccess } from "@/features/scans/use-scan-access";
import { formatMoment, formatNumber } from "@/lib/format";
import { scanSessionQuery } from "@/lib/work-queries";

const BACK = { href: "/scans", label: "رجوع إلى سجل فحص الباركود" };

export default function ScanSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const raw = use(params).id;
  const id = /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= 2147483647 ? Number(raw) : 0;
  const { me, scope, allowed } = useScanAccess();
  const base = scanSessionQuery(id);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, "detail", scope],
    enabled: allowed && !!id,
    retry: false,
    refetchOnMount: "always",
    refetchInterval: (q) => (q.state.data?.closedAt === null ? 30000 : false),
  });
  const session =
    query.isSuccess && query.isFetchedAfterMount && !query.isPaused && !query.isPlaceholderData
      ? query.data
      : undefined;
  if (
    !allowed ||
    !id ||
    (session && (session.id !== id || (me.scope === "branch" && me.branchId !== session.branchId)))
  ) {
    return (
      <Page title="عمل مسح" back={BACK}>
        <Notice tone="warn">
          <p role="alert">{!id ? "رقم عمل المسح غير صالح." : "عمل المسح غير متاح في نطاقك."}</p>
        </Notice>
      </Page>
    );
  }
  if (!session)
    return (
      <Page title="عمل مسح" back={BACK}>
        <Panel>
          {query.isPaused ? (
            <p role="status" className="p-4">
              بانتظار الاتصال لتحديث العمل.
            </p>
          ) : (
            <ListState
              query={{ isPending: !query.isError, error: query.error, refetch: query.refetch }}
              empty={false}
              emptyText=""
            />
          )}
        </Panel>
      </Page>
    );
  const { counters } = session;
  return (
    <Page
      title={SCAN_KIND_LABELS[session.kind]}
      back={BACK}
      description={[
        `عمل ${session.id}`,
        session.subject,
        session.branchName,
        session.openedByName,
        session.closedAt ? `انتهى ${formatMoment(session.closedAt)}` : "مفتوح",
      ]
        .filter(Boolean)
        .join("، ")}
      actions={
        session.tripId && can(me, "shipments.read") ? (
          <ButtonLink prefetch={false} href={`/trips/${session.tripId}`}>
            فتح الرحلة
          </ButtonLink>
        ) : undefined
      }
      download={{ name: "scan-session", filters: { id } }}
      header={
        <Headline
          value={formatNumber(counters.scanned)}
          label="مُسحت وقُبلت"
          figures={[
            { label: "لم تُمسح", value: formatNumber(counters.missing) },
            { label: "رموز لم تُقبل", value: formatNumber(counters.extra) },
            { label: "بدأ", value: formatMoment(session.openedAt) },
          ]}
        />
      }
    >
      <Recent key={`${scope}:${id}`} session={session} />
    </Page>
  );
}

const plain = (s: string) => placeKey(s.toLowerCase().replace(/[ـً-ٰٟ]/g, ""));
function Recent({ session }: { session: ScanSession }) {
  const [selected, select] = useState<ScanOutcome>();
  const [text, setText] = useState("");
  const term = plain(text);
  const matches = term
    ? session.scans.filter((scan) =>
        plain([scan.code, scan.message, scan.place?.name].join(" ")).includes(term),
      )
    : session.scans;
  const rows = selected ? matches.filter((scan) => outcomeOf(scan.reason) === selected) : matches;
  return (
    <Panel>
      <PanelTitle>آخر المسحات</PanelTitle>
      {session.scans.length === 0 ? (
        <p className="p-5 text-muted">لا مسحات محفوظة في هذا العمل.</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-2 px-4 pb-4">
            <p className="text-sm text-muted">
              البحث والعدادات أدناه تخص آخر {formatNumber(session.scans.length)} مسحة. التنزيل يشمل
              سجل العمل المحفوظ.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput label="الرمز أو الرسالة أو المكان" value={text} onChange={setText} />
              <fieldset aria-label="نتائج المسحات" className="flex min-w-0 flex-wrap gap-1">
                <Toggle pressed={!selected} onChange={() => select(undefined)}>
                  الكل {formatNumber(matches.length)}
                </Toggle>
                {SCAN_OUTCOMES.map((outcome) => (
                  <Toggle
                    key={outcome}
                    pressed={selected === outcome}
                    onChange={() => select(outcome)}
                  >
                    {SCAN_OUTCOME_LABELS[outcome]}{" "}
                    {formatNumber(
                      matches.filter((scan) => outcomeOf(scan.reason) === outcome).length,
                    )}
                  </Toggle>
                ))}
              </fieldset>
              {(text || selected) && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setText("");
                    select(undefined);
                  }}
                >
                  مسح التصفية
                </Button>
              )}
            </div>
          </div>
          {rows.length ? (
            <Table head={["الرقم", "النتيجة", "الرسالة", "الوقت"]}>
              {rows.map((scan) => (
                <tr key={scan.id}>
                  <td className="font-semibold">
                    <bdi dir="ltr" className="break-all">
                      {scan.code}
                    </bdi>
                    {scan.count > 1 && (
                      <span className="block text-xs text-muted">
                        الشحنات {formatNumber(scan.count)}
                      </span>
                    )}
                  </td>
                  <td data-beside>
                    <ScanResult reason={scan.reason} />
                  </td>
                  <td className="wrap-anywhere">
                    {scan.message}
                    {scan.place && (
                      <span className="block text-xs text-muted">{scan.place.name}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{formatMoment(scan.at)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 pb-4" role="status">
              لا مسحة مطابقة في آخر المسحات.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

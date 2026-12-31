"use client";

import {
  CARRIER_LINE_KINDS,
  CARRIER_PAY_WAYS,
  type CarrierLine,
  PORTAL_LINE_FILTERS,
  type PortalSettlement,
  WORDS_TO_THEM,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  BigAmount,
  Button,
  Lines,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { PlainDownload } from "@/features/downloads/plain-download";
import { type AskedPeriod, PeriodFields, thisMonth } from "@/features/reconciliation/period-fields";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { netOf, whoPaysWhom } from "./account-words";
import { portalHomeQuery, portalLinesQuery, portalSettlementsQuery } from "./queries";
import { CarrierPage, downloadOf } from "./shell/page";

type LineFilter = keyof typeof PORTAL_LINE_FILTERS;
const FILTERS = Object.keys(PORTAL_LINE_FILTERS) as LineFilter[];

/** الصافي ومن يدفعه، ثم بنوده شحنة شحنة. تُسوّى عندنا، ومن هنا تُقرأ */
export function CarrierAccountPage() {
  const [{ filter: asked, settlement }, setFilters] = useFilters("filter", "settlement");
  const filter = FILTERS.find((one) => one === asked) ?? "open";
  const filters = { filter, settlementId: settlement };
  return (
    <CarrierPage
      title="الحساب"
      download={{ name: "portal-lines", filters }}
      actions={<Statement />}
    >
      <div className="grid items-start gap-4.5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="max-xl:order-last">
          <PanelTitle>{settlement ? `بنود التسوية ${settlement}` : "شحنة شحنة"}</PanelTitle>
          <div className="px-4 pb-3">
            <Strip>
              {FILTERS.map((one) => (
                <Toggle
                  key={one}
                  pressed={filter === one}
                  onChange={() => setFilters({ filter: one, settlement: "" })}
                >
                  {PORTAL_LINE_FILTERS[one]}
                </Toggle>
              ))}
            </Strip>
          </div>
          <Items filters={filters} />
        </Panel>
        <div className="grid min-w-0 gap-4.5">
          <Net />
          <Settlements onOpen={(id) => setFilters({ filter: "settled", settlement: String(id) })} />
        </div>
      </div>
    </CarrierPage>
  );
}

function Net() {
  const query = useQuery(portalHomeQuery);
  const account = query.data?.account;
  /** يُطرح. الإشارة على يسار الرقم كما في كل شاشاتنا */
  const less = (amount: number) => <bdi>{formatNumber(amount === 0 ? 0 : -amount)}</bdi>;
  return (
    <Panel>
      <PanelTitle>الحساب بيننا</PanelTitle>
      {account ? (
        <div className="grid gap-4 px-5 pb-5">
          <BigAmount label={whoPaysWhom(account)}>
            {formatNumber(Math.abs(netOf(account)))}
          </BigAmount>
          <Lines
            items={[
              ["قبضتم من زبائننا", formatNumber(account.cash)],
              ["أجرتكم منه", less(account.fee)],
              ...(account.other === 0
                ? []
                : ([
                    [
                      "رواجع وضائع وتصحيح",
                      account.other < 0 ? less(-account.other) : formatNumber(account.other),
                    ],
                  ] as const)),
              ...(account.weOwe === 0
                ? []
                : ([["قبضنا لكم، بعد أجرتنا", less(account.weOwe)]] as const)),
              ...(account.disputed === 0
                ? []
                : ([["موقوف حتى يُحسم، خارج الصافي", formatNumber(account.disputed)]] as const)),
            ]}
          />
          <p className="text-sm text-muted">
            نسوّي الحساب معكم في موعده. إذا كان فيه ما لا تعرفونه فطابقوا كشفكم أولاً.
          </p>
        </div>
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
    </Panel>
  );
}

function Items({ filters }: { filters: { filter: LineFilter; settlementId: string } }) {
  const query = useInfiniteQuery(portalLinesQuery(filters));
  const lines = query.data?.pages.flatMap((page) => page.items) ?? [];
  // ما لم يُسوَّ كله ينتظر التسوية، فلا عمود يقولها في كل سطر
  const hasState = filters.filter !== "open" || lines.some(({ isDisputed }) => isDisputed);
  return (
    <>
      {lines.length > 0 && (
        <Table
          head={["الشحنة", "البند", "قبضتم", "أجرتكم", "عليكم", ...(hasState ? ["الحالة"] : [])]}
        >
          {lines.map((line) => (
            <tr key={line.id}>
              <td>
                {line.number ? (
                  <Link href={`/shipments/${line.number}`} className={textLink}>
                    <bdi>{line.number}</bdi>
                  </Link>
                ) : (
                  "بلا شحنة"
                )}
                <span className="block text-xs text-muted">{formatMoment(line.at)}</span>
              </td>
              <td>{CARRIER_LINE_KINDS[line.kind]}</td>
              <td className="tabular-nums">{formatNumber(line.cash)}</td>
              <td className="tabular-nums">{formatNumber(line.fee)}</td>
              <td className="font-semibold tabular-nums">
                {line.isDisputed ? "موقوف" : signed(line.amount)}
              </td>
              {hasState && (
                <td>
                  <LineState line={line} />
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={lines.length === 0} emptyText="لا بنود هنا." />
      <LoadMore query={query} />
    </>
  );
}

/** ما هو لكم من سطر واحد يُكتب بكلمته، لا بعلامة سالب */
const signed = (amount: number) =>
  amount < 0 ? `${formatNumber(-amount)} لكم` : formatNumber(amount);

function LineState({ line: { isDisputed, saidCash, settlementId } }: { line: CarrierLine }) {
  if (isDisputed) return <Badge tone="warn">قلتم {formatNumber(saidCash ?? 0)}</Badge>;
  return settlementId === null ? (
    <Badge tone="neutral">ينتظر التسوية</Badge>
  ) : (
    <Badge tone="good">تسوية {formatNumber(settlementId)}</Badge>
  );
}

function Settlements({ onOpen }: { onOpen: (id: number) => void }) {
  const items = useQuery(portalSettlementsQuery).data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>التسويات السابقة</PanelTitle>
      <Rows>
        {items.map((one) => (
          <Row
            key={one.id}
            title={settledText(one)}
            detail={[
              `التسوية ${one.id}`,
              one.way && CARRIER_PAY_WAYS[one.way],
              one.reference,
              formatMoment(one.at),
            ]
              .filter(Boolean)
              .join("، ")}
            aside={
              <Button
                variant="quiet"
                aria-label={`بنود التسوية ${one.id}`}
                onClick={() => onOpen(one.id)}
              >
                بنودها
              </Button>
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}

function settledText(one: Pick<PortalSettlement, "theyOwe" | "weOwe">): string {
  const net = one.theyOwe - one.weOwe;
  if (net === 0) return "تساوى الحسابان";
  return `${net > 0 ? "دفعتم لنا" : "دفعنا لكم"} ${formatNumber(Math.abs(net))}`;
}

/** كشفنا لأيام يختارونها. بعد أن يصححوه يُرفع في المطابقة كما هو */
function Statement() {
  const [period, setPeriod] = useState<AskedPeriod>(thisMonth);
  return (
    <PlainDownload
      title="كشف الحساب"
      label="كشف الحساب"
      description="ما عندنا من شحناتكم ومبالغها وأجوركم، لأي أيام."
      save={(format) => downloadOf({ name: "portal-statement", filters: { ...period } }, format)}
    >
      <PeriodFields
        period={period}
        words={WORDS_TO_THEM}
        errors={{}}
        onChange={(change) => setPeriod({ ...period, ...change })}
      />
    </PlainDownload>
  );
}

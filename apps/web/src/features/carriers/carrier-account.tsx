"use client";

import {
  CARRIER_LINE_FILTERS,
  CARRIER_LINE_KINDS,
  type CarrierFile,
  type CarrierLine,
  type CarrierLineFilter,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ButtonLink,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { carrierLinesQuery } from "@/lib/carrier-queries";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { CarrierLossDialog, CarrierVerdictDialog } from "./carrier-account-dialogs";
import { CarrierSettle } from "./carrier-settle";
import { CarrierSettlements } from "./carrier-settlements";
import { backToFile } from "./with-carrier";

const FILTERS = Object.keys(CARRIER_LINE_FILTERS) as CarrierLineFilter[];

/** بنود الحساب، وبجانبها الصافي وتسويته. الموقوف ظاهر وخارج المجموع */
export function CarrierAccount({ carrier }: { carrier: CarrierFile }) {
  const { id, name, money, can: may } = carrier;
  const [{ filter: asked }, setFilters] = useFilters("filter");
  const filter = FILTERS.find((one) => one === asked) ?? "open";
  const [losing, setLosing] = useState(false);
  if (!money) {
    return (
      <Page title={`حساب ${name}`} back={backToFile(carrier)}>
        <Notice tone="neutral">حساب الشركات للإدارة العامة.</Notice>
      </Page>
    );
  }
  return (
    <Page
      title={`تسوية ${name}`}
      back={backToFile(carrier)}
      download={{ name: "carrier-lines", filters: { id, filter } }}
      actions={
        may.charge && (
          <Button variant="secondary" onClick={() => setLosing(true)}>
            ضاعت عندها شحنة
          </Button>
        )
      }
    >
      <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              money.ourCash > 0 && (
                <ButtonLink href={`/merchants/${id}/money`}>ما سلّمناه لها</ButtonLink>
              )
            }
          >
            ما عليها لنا
          </PanelTitle>
          <div className="px-4 pb-3">
            <Strip>
              {FILTERS.map((one) => (
                <Toggle
                  key={one}
                  pressed={filter === one}
                  onChange={() => setFilters({ filter: one })}
                >
                  {CARRIER_LINE_FILTERS[one]}
                  {one === "disputed" && carrier.disputedLines > 0 && (
                    <b className="ms-2 tabular-nums">{formatNumber(carrier.disputedLines)}</b>
                  )}
                </Toggle>
              ))}
            </Strip>
          </div>
          <Items id={id} filter={filter} mayDecide={may.decide} />
        </Panel>
        <div className="flex min-w-0 flex-col gap-5">
          <CarrierSettle carrier={carrier} money={money} />
          <CarrierSettlements id={id} />
        </div>
      </div>
      {losing && <CarrierLossDialog id={id} onClose={() => setLosing(false)} />}
    </Page>
  );
}

function Items({
  id,
  filter,
  mayDecide,
}: {
  id: number;
  filter: CarrierLineFilter;
  mayDecide: boolean;
}) {
  const query = useInfiniteQuery(carrierLinesQuery(id, filter));
  const lines = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [deciding, setDeciding] = useState<CarrierLine>();
  return (
    <>
      {lines.length > 0 && (
        <Table head={["الشحنة", "البند", "المقبوض", "الأجرة", "الصافي", "الحالة"]}>
          {lines.map((line) => (
            <tr key={line.id}>
              <td>
                <Link href={`/shipments/${line.number}`} className={textLink}>
                  {line.number}
                </Link>
                <span className="block text-xs text-muted">{formatMoment(line.at)}</span>
              </td>
              <td>{CARRIER_LINE_KINDS[line.kind]}</td>
              <td className="tabular-nums">{formatNumber(line.cash)}</td>
              <td className="tabular-nums">{formatNumber(line.fee)}</td>
              <td className="font-semibold tabular-nums">
                {line.isDisputed ? "موقوف" : formatNumber(line.amount)}
              </td>
              <td>
                <LineState line={line} />
                {line.isDisputed && mayDecide && (
                  <Button
                    variant="quiet"
                    aria-label={`احسم مبلغ ${line.number}`}
                    onClick={() => setDeciding(line)}
                  >
                    احسمه
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={lines.length === 0} emptyText="لا بنود هنا." />
      <LoadMore query={query} />
      {deciding && <CarrierVerdictDialog line={deciding} onClose={() => setDeciding(undefined)} />}
    </>
  );
}

function LineState({ line: { isDisputed, saidCash, settlementId } }: { line: CarrierLine }) {
  if (isDisputed) return <Badge tone="warn">تقول {formatNumber(saidCash ?? 0)}</Badge>;
  if (settlementId !== null) {
    return <Badge tone="neutral">في تسوية {formatNumber(settlementId)}</Badge>;
  }
  return <Badge tone="good">مطابق</Badge>;
}

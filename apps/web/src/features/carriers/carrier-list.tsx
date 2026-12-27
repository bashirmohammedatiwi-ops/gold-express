"use client";

import { type CarrierRow, can, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleHelp, Plus } from "lucide-react";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import {
  Badge,
  ButtonLink,
  Headline,
  IconTile,
  ListState,
  OpenLink,
  Panel,
  Row,
  Rows,
  Table,
} from "@/components/ui";
import { carriersQuery } from "@/lib/carrier-queries";
import { formatNumber } from "@/lib/format";
import { BRANCH_TABS, STORE_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { countedStatuses, linkBadge, netText } from "./carrier-words";
import { LimitCell } from "./limit-bar";

/** كل الشركات: من يدفع لمن، وكم بقي لها من حدها. ما يحتاج قراراً فوقها، وواحد فقط */
export function CarrierList() {
  const me = useMe();
  const isOffice = me.scope !== "branch";
  const query = useQuery(carriersQuery);
  const carriers = query.data?.items ?? [];
  const waiting = carriers.find(({ unknownCodes }) => unknownCodes > 0);
  return (
    <Page
      title="شركات التوصيل"
      description="نسلّمها شحنات، ونستلم منها"
      download={{ name: "carriers" }}
      actions={
        me.scope === "company" &&
        can(me, "partners.write") && (
          <ButtonLink href="/carriers/new" variant={waiting ? "primary" : "gold"}>
            <Plus aria-hidden className="size-4" />
            شركة جديدة
          </ButtonLink>
        )
      }
      header={
        <>
          {carriers.length > 0 && <Totals carriers={carriers} />}
          <SectionTabs label="شاشات القسم" tabs={isOffice ? BRANCH_TABS : STORE_TABS} />
        </>
      }
    >
      {waiting && (
        <Panel waiting className="bg-gold-wash!">
          <Rows>
            <Row
              mark={<IconTile icon={CircleHelp} tone="warn" />}
              title={`${countedStatuses(waiting.unknownCodes)} من ${waiting.name} بلا معنى عندنا`}
              detail={`تنتظرها ${counted(waiting.unknownParcels, "shipment")} حتى يُحدد المعنى.`}
              asideBelow
              aside={
                <ButtonLink href={`/carriers/${waiting.id}/statuses`} variant="gold">
                  حدد المعنى
                </ButtonLink>
              }
            />
          </Rows>
        </Panel>
      )}
      <Panel>
        {carriers.length > 0 && <Carriers carriers={carriers} />}
        <ListState
          query={query}
          empty={carriers.length === 0}
          emptyText="لا توجد شركة توصيل بعد. أضف واحدة بعد أن تتفق معها."
        />
      </Panel>
    </Page>
  );
}

const sum = (carriers: CarrierRow[], of: (carrier: CarrierRow) => number) =>
  carriers.reduce((total, carrier) => total + of(carrier), 0);

function Totals({ carriers }: { carriers: CarrierRow[] }) {
  const held = sum(carriers, (one) => one.held);
  const decisions = sum(carriers, (one) => one.unknownCodes + one.disputedLines);
  const silent = { label: "بلا خبر منذ يوم", value: formatNumber(sum(carriers, (c) => c.silent)) };
  if (carriers.some(({ net }) => net === null)) {
    return <Headline value={formatNumber(held)} label="شحنة بعهدتها الآن" figures={[silent]} />;
  }
  const net = sum(carriers, (one) => one.net ?? 0);
  return (
    <Headline
      value={formatNumber(Math.abs(net))}
      label={net < 0 ? "صافي ما لها عندنا" : "صافي ما لنا عندها"}
      figures={[
        { label: "شحنة بعهدتها الآن", value: formatNumber(held) },
        { label: "تنتظر قرارك", value: formatNumber(decisions), isAlert: decisions > 0 },
      ]}
    />
  );
}

function Carriers({ carriers }: { carriers: CarrierRow[] }) {
  const seesMoney = carriers.some(({ net }) => net !== null);
  return (
    <Table
      head={[
        "الشركة",
        "بعهدتها",
        "بلا خبر منذ يوم",
        ...(seesMoney ? ["الصافي", "من حد دينها"] : []),
        "ربط نظامها",
        "",
      ]}
    >
      {carriers.map((carrier) => {
        const { id, name, held, silent, net, exposure, debtCeiling } = carrier;
        const { tone, text } = linkBadge(carrier);
        return (
          <tr key={id}>
            <td className="font-semibold">{name}</td>
            <td className="tabular-nums">{formatNumber(held)}</td>
            <td className="tabular-nums">{silent > 0 ? formatNumber(silent) : "لا شيء"}</td>
            {seesMoney && (
              <>
                <td className="tabular-nums">{netText(net ?? 0)}</td>
                <td>
                  {debtCeiling ? (
                    <LimitCell used={exposure ?? 0} limit={debtCeiling} />
                  ) : (
                    <span className="text-muted">بلا حد بعد</span>
                  )}
                </td>
              </>
            )}
            <td>
              <Badge tone={tone}>{text}</Badge>
            </td>
            <td className="text-end">
              <OpenLink href={`/carriers/${id}`} label={`فتح ${name}`} />
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

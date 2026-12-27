"use client";

import { type CompanyGoodsFile, GOODS_KINDS, GOODS_STEPS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Beside } from "@/components/beside";
import { EventList } from "@/components/event-list";
import { Page } from "@/components/page";
import { ButtonLink, Lines, ListState, Panel } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { companyGoodsFileQuery } from "@/lib/work-queries";
import { GoodsWork } from "./goods-work";

/** بضاعة واحدة في صفحتها، على الهاتف ومن قضيتها */
export function GoodsPage({ id }: { id: number }) {
  const goods = useQuery(companyGoodsFileQuery(id)).data;
  return (
    <Page
      title={goods ? `بضاعة ${goods.merchantName}` : "بضاعة الشركة"}
      description={goods && `${GOODS_KINDS[goods.kind]}، الشحنة ${goods.number}`}
      back={{ href: "/company-goods", label: "رجوع إلى بضاعة الشركة" }}
      download={{ name: "goods-file", filters: { id } }}
    >
      <GoodsContent id={id} />
    </Page>
  );
}

/** العمل عليها، ومن دفع ثمنها وما حدث لها */
export function GoodsContent({ id, isBesideList = false }: { id: number; isBesideList?: boolean }) {
  const query = useQuery(companyGoodsFileQuery(id));
  const { data: goods } = query;
  if (!goods) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <Beside
      label="كلفتها وما حدث لها"
      folds={isBesideList}
      details={
        <>
          <Lines items={costLines(goods)} />
          <ButtonLink href={`/cases/${goods.caseId}`}>افتح قضيتها وأدلتها</ButtonLink>
          <EventList
            label="ما حدث للبضاعة"
            events={goods.history.map(({ step, byName, ...event }) => ({
              ...{ ...event, title: GOODS_STEPS[step], actorName: byName },
            }))}
          />
        </>
      }
    >
      {(folded) => <GoodsWork goods={goods} details={folded} />}
    </Beside>
  );
}

function costLines(goods: CompanyGoodsFile): [string, string][] {
  const { cost, employeeBears, carrierBears, decision } = goods;
  const lines: [string, string][] = [
    ["مصروفها على", goods.branchName],
    ["دفعنا عنها", formatNumber(cost)],
  ];
  if (employeeBears > 0) lines.push(["يتحمله موظف", formatNumber(employeeBears)]);
  if (carrierBears > 0) lines.push(["تتحمله شركة التوصيل", formatNumber(carrierBears)]);
  if (decision?.soldFor) lines.push(["بيعت بـ", formatNumber(decision.soldFor)]);
  lines.push(["صارت لنا", formatMoment(goods.addedAt)]);
  return lines;
}

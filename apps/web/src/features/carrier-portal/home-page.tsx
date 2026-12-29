"use client";

import { counted, type PortalHome } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CircleCheck, FileDiff, PackageCheck, PackageOpen } from "lucide-react";
import {
  BigAmount,
  ButtonLink,
  Headline,
  IconTile,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { netOf, whoPaysWhom } from "./account-words";
import { portalHomeQuery, useCarrierUser } from "./queries";
import { CarrierPage } from "./shell/page";

/** ما عندهم الآن، وما ينتظرهم بترتيب العمل، والصافي لمن يراه */
export function CarrierHomePage() {
  const { carrierName, mayTell } = useCarrierUser();
  const query = useQuery(portalHomeQuery);
  const home = query.data;
  return (
    <CarrierPage
      title={carrierName}
      header={
        home && (
          <div className="pb-4.5">
            <Headline
              value={formatNumber(home.counts.with_you)}
              label="شحنة عندكم الآن"
              figures={[
                {
                  ...{ label: "تؤكدون استلامها", href: "/receive" },
                  value: formatNumber(home.counts.waiting),
                  isAlert: home.counts.waiting > 0,
                },
                {
                  ...{ label: "ترجع إلينا", href: "/shipments?view=to_return" },
                  value: formatNumber(home.counts.to_return),
                },
              ]}
            />
          </div>
        )
      }
    >
      {!mayTell && <NotFromHere />}
      <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel>
          <PanelTitle aside={<ButtonLink href="/shipments">كل الشحنات</ButtonLink>}>
            ما ينتظركم
          </PanelTitle>
          {home && <Next home={home} mayTell={mayTell} />}
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
        {home?.account && (
          <Panel>
            <PanelTitle>الحساب بيننا</PanelTitle>
            <div className="grid gap-4 px-5 pb-5">
              <BigAmount label={whoPaysWhom(home.account)}>
                {formatNumber(Math.abs(netOf(home.account)))}
              </BigAmount>
              <ButtonLink href="/account">افتح الحساب</ButtonLink>
            </div>
          </Panel>
        )}
      </div>
    </CarrierPage>
  );
}

/** لا يصل خبر الشحنة من طريقين */
export const NotFromHere = () => (
  <Notice tone="neutral">
    أخبار شحناتكم تصلنا من نظامكم أو من موظفنا، فلا تُسجل من هنا. ترون الشحنات والحساب كما هي عندنا.
  </Notice>
);

/** بترتيب يومهم. ما لا شيء فيه لا يظهر */
function Next({ home: { counts, asked }, mayTell }: { home: PortalHome; mayTell: boolean }) {
  const steps = [
    {
      ...{ count: mayTell ? counts.waiting : 0, icon: PackageCheck, href: "/receive" },
      title: `${counted(counts.waiting, "shipment")} تؤكدون استلامها`,
      detail: "خرجت من مخزننا إليكم",
    },
    {
      ...{ count: counts.due, icon: CalendarClock, href: "/shipments?view=due" },
      title: `${counted(counts.due, "shipment")} حان موعدها`,
      detail: "أجّلتموها إلى اليوم أو قبله",
    },
    {
      ...{ count: counts.to_return, icon: PackageOpen, href: "/shipments?view=to_return" },
      title: `${counted(counts.to_return, "shipment")} ترجع إلينا`,
      detail: "أعيدوها إلى فرعنا، ثم سجّلوا أنكم أعدتموها",
    },
    {
      ...{ count: asked, icon: FileDiff, href: "/reconciliation" },
      title: `${counted(asked, "gap")} في المطابقة تنتظر جوابكم`,
      detail: "سألناكم عنها، والتسوية بعدها أسهل",
    },
  ].filter(({ count }) => count > 0);
  return (
    <Rows>
      {steps.map(({ icon, href, title, detail }) => (
        <Row
          key={href}
          href={href}
          mark={<IconTile icon={icon} tone="warn" />}
          title={title}
          detail={detail}
        />
      ))}
      {steps.length === 0 && (
        <Row
          mark={<IconTile icon={CircleCheck} tone="brand" />}
          title="لا شيء ينتظركم الآن"
          detail={
            counts.with_you > 0 && mayTell
              ? "سجّلوا ما يحدث للشحنات التي عندكم في وقته"
              : "حين نسلّمكم شحنات تظهر هنا"
          }
        />
      )}
    </Rows>
  );
}

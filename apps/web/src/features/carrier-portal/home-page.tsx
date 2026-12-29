"use client";

import { counted, type PortalHome } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  FileDiff,
  PackageCheck,
  PackageOpen,
} from "lucide-react";
import Link from "next/link";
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
      <div
        className={
          home?.account
            ? "grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]"
            : "grid max-w-4xl gap-4.5"
        }
      >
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
            <div className="mx-4 mb-4 grid gap-4 rounded-control bg-sand p-4">
              <BigAmount label={whoPaysWhom(home.account)}>
                {formatNumber(Math.abs(netOf(home.account)))}
              </BigAmount>
              <ButtonLink href="/account" variant="primary">
                افتح الحساب
                <ArrowLeft aria-hidden className="size-4.5" />
              </ButtonLink>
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
  return <NextActions steps={steps} withYou={counts.with_you} mayTell={mayTell} />;
}

interface Action {
  icon: typeof CalendarClock;
  href: string;
  title: string;
  detail: string;
}

/** أول عمل في يوم الشركة له مكان ثابت، وبعده بقية الأعمال بنفس ترتيبها. */
function NextActions({
  steps: [first, ...others],
  withYou,
  mayTell,
}: {
  steps: Action[];
  withYou: number;
  mayTell: boolean;
}) {
  return (
    <Rows>
      {first && (
        <li className="py-3">
          <Link
            href={first.href}
            className="group flex items-center gap-3 rounded-control border border-gold/50 bg-gold-wash p-3.5 hover:border-gold"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gold text-on-gold">
              <first.icon aria-hidden className="size-5.5" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-gold-text">{first.title}</b>
              <span className="block text-sm text-muted">{first.detail}</span>
            </span>
            <ArrowLeft aria-hidden className="size-5 shrink-0 text-gold-text" />
          </Link>
        </li>
      )}
      {others.map(({ icon, href, title, detail }) => (
        <Row
          key={href}
          href={href}
          mark={<IconTile icon={icon} tone="brand" />}
          title={title}
          detail={detail}
        />
      ))}
      {!first && (
        <Row
          mark={<IconTile icon={CircleCheck} tone="brand" />}
          title="لا شيء ينتظركم الآن"
          detail={
            withYou > 0 && mayTell
              ? "سجّلوا ما يحدث للشحنات التي عندكم في وقته"
              : "حين نسلّمكم شحنات تظهر هنا"
          }
        />
      )}
    </Rows>
  );
}

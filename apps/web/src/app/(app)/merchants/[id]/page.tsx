"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PackagePlus, Pencil, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Facts } from "@/components/facts";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  Headline,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  textLink,
} from "@/components/ui";
import { MerchantAgreements } from "@/features/agreements/merchant-agreements";
import { MerchantCardPanel } from "@/features/customers/merchant-card-panel";
import { ActivationPanel } from "@/features/merchants/activation-panel";
import {
  FadingNotice,
  ProfitPanel,
  ReturnsPanel,
  WeeksPanel,
} from "@/features/merchants/activity-panels";
import { KeysPanel } from "@/features/merchants/keys-panel";
import { MerchantDialog } from "@/features/merchants/merchant-dialog";
import { MergePanel } from "@/features/merchants/merge-panel";
import { PartnerPanel } from "@/features/merchants/partner-panel";
import { PriceListPanel } from "@/features/merchants/price-list-panel";
import { StoresPanel } from "@/features/merchants/stores-panel";
import { TeamPanel } from "@/features/merchants/team-panel";
import { formatMoment, formatNumber } from "@/lib/format";
import { seesMerchantMoney } from "@/lib/nav";
import { activationQuery, merchantActivityQuery, merchantQuery, useMe } from "@/lib/queries";

export default function MerchantPage() {
  const me = useMe();
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(merchantQuery(id));
  const work = useQuery(merchantActivityQuery(id)).data;
  const isActivated = useQuery(activationQuery(id)).data?.latest?.state === "approved";
  const [editing, setEditing] = useState(false);
  const { data: merchant } = query;
  const back = { href: "/merchants", label: "رجوع إلى التجار" };
  if (!merchant) {
    return (
      <Page title="ملف التاجر" back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { activity } = merchant;
  return (
    <Page
      title={merchant.name}
      back={back}
      description={`تاجر في ${merchant.branchName}`}
      download={{ name: "merchant", filters: { id } }}
      actions={
        <>
          {seesMerchantMoney(me) && (
            <ButtonLink href={`/merchants/${merchant.id}/money`}>
              <Wallet aria-hidden className="size-4" />
              حسابه
            </ButtonLink>
          )}
          {can(me, "merchants.write") && !merchant.mergedInto && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              <Pencil aria-hidden className="size-4" />
              تعديل
            </Button>
          )}
          {can(me, "shipments.write") && merchant.isActive && (
            <ButtonLink variant="gold" href={`/shipments/new?merchantId=${merchant.id}`}>
              <PackagePlus aria-hidden className="size-4" />
              شحنة منه
            </ButtonLink>
          )}
        </>
      }
      header={
        <Headline
          value={formatNumber(activity.open)}
          label="من شحناته مفتوحة الآن"
          figures={[
            { label: "أرسلها في شهر", value: formatNumber(activity.sent) },
            { label: "منها سُلّمت", value: formatNumber(activity.delivered) },
            { label: "ورجعت له", value: formatNumber(activity.returned) },
          ]}
        />
      }
    >
      {merchant.mergedInto && (
        <Notice tone="neutral">
          ضُم هذا الحساب إلى{" "}
          <Link href={`/merchants/${merchant.mergedInto.id}`} className={textLink}>
            {merchant.mergedInto.name}
          </Link>
          . شحناته وكشوفه القديمة تبقى هنا، وما لم يُدفع منها يخرج هناك.
        </Notice>
      )}
      {!merchant.isActive && !merchant.mergedInto && (
        <Notice tone="bad">متوقف، ولا تُقبل منه شحنات جديدة. السبب: {merchant.stopReason}</Notice>
      )}
      {work?.fading && <FadingNotice fading={work.fading} />}
      {!isActivated && <ActivationPanel merchant={merchant} />}
      {/* على الهاتف: من هو أولاً، ثم عمله ومتاجره ومن يعمل معه، وأسعاره واتفاقه في الآخر */}
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr] xl:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-4.5 xl:row-span-2">
          {work && <WeeksPanel merchantId={id} weeks={work.weeks} />}
          {work && <ReturnsPanel merchantId={id} activity={work} />}
          <StoresPanel merchant={merchant} />
          <TeamPanel merchant={merchant} />
          <KeysPanel merchant={merchant} />
          {can(me, "prices.read") && <MerchantAgreements merchant={merchant} />}
        </div>
        <div className="min-w-0 max-xl:order-first">
          <Panel>
            <PanelTitle
              aside={
                <Link href={`/shipments?merchantId=${merchant.id}`} className={textLink}>
                  كل شحناته
                </Link>
              }
            >
              بيانات التاجر
            </PanelTitle>
            <Facts
              items={[
                [
                  "الموبايل",
                  <bdi key="phone" dir="ltr">
                    {merchant.phone}
                  </bdi>,
                ],
                ["العنوان", merchant.address],
                ["نوع البضاعة", merchant.goodsType],
                ["فتح الطرد قبل الدفع", merchant.allowOpen ? "يُسمح" : "لا يُسمح"],
                // غير الموثوق هو المعتاد، فلا يُكتب عنه شيء
                ...(merchant.trustReason === null
                  ? []
                  : [["موثوق", merchant.trustReason] satisfies [string, string]]),
                [
                  "متابعة شحناته",
                  merchant.noFollowUpReason === null
                    ? "يتصل موظف المتابعة بزبائنه"
                    : `معفى: ${merchant.noFollowUpReason}`,
                ],
                [
                  "آخر شحنة",
                  activity.lastShipmentAt ? formatMoment(activity.lastShipmentAt) : "لم يرسل بعد",
                ],
              ]}
            />
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-4.5">
          {work && (
            <ProfitPanel
              merchantId={id}
              activity={work}
              place={me.branchName ?? me.regionName ?? null}
            />
          )}
          <PriceListPanel merchant={merchant} />
          {isActivated && <ActivationPanel merchant={merchant} />}
          <PartnerPanel merchant={merchant} />
          {me.scope === "company" && can(me, "merchants.write") && (
            <MerchantCardPanel merchantId={merchant.id} />
          )}
          <MergePanel merchant={merchant} />
        </div>
      </div>
      {editing && <MerchantDialog merchant={merchant} onClose={() => setEditing(false)} />}
    </Page>
  );
}

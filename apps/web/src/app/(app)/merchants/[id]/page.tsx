"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PackagePlus, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Facts } from "@/components/facts";
import {
  Button,
  ButtonLink,
  ListState,
  Notice,
  Page,
  Panel,
  PanelTitle,
  textLink,
} from "@/components/ui";
import { MerchantAgreements } from "@/features/agreements/merchant-agreements";
import { MerchantDialog } from "@/features/merchants/merchant-dialog";
import { PriceListPanel } from "@/features/merchants/price-list-panel";
import { StoresPanel } from "@/features/merchants/stores-panel";
import { formatMoment, formatNumber } from "@/lib/format";
import { merchantQuery, useMe } from "@/lib/queries";

export default function MerchantPage() {
  const me = useMe();
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(merchantQuery(id));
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
      hero
      title={merchant.name}
      back={back}
      description={`تاجر في ${merchant.branchName}`}
      actions={
        <>
          {can(me, "merchants.write") && (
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
        <ul className="grid grid-cols-2 gap-y-5 sm:grid-cols-4">
          {(
            [
              ["مفتوحة الآن", activity.open],
              ["أرسلها في 30 يوماً", activity.sent],
              ["منها سُلّمت", activity.delivered],
              ["ومنها رجعت له", activity.returned],
            ] as const
          ).map(([label, value]) => (
            <li key={label} className="border-white/25 px-4 first:ps-0 not-first:border-s">
              <span className="text-on-brand-muted">{label}</span>
              <span className="figure block text-3xl">{formatNumber(value)}</span>
            </li>
          ))}
        </ul>
      }
    >
      {!merchant.isActive && (
        <Notice tone="bad">متوقف، ولا تُقبل منه شحنات جديدة. السبب: {merchant.stopReason}</Notice>
      )}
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
            [
              "آخر شحنة",
              activity.lastShipmentAt ? formatMoment(activity.lastShipmentAt) : "لم يرسل بعد",
            ],
          ]}
        />
      </Panel>
      <StoresPanel merchant={merchant} />
      <PriceListPanel merchant={merchant} />
      {can(me, "prices.read") && <MerchantAgreements merchant={merchant} />}
      {editing && <MerchantDialog merchant={merchant} onClose={() => setEditing(false)} />}
    </Page>
  );
}

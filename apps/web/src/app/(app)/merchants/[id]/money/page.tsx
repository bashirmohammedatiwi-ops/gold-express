"use client";

import { can, PAYOUT_STATUS_LABELS } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  Headline,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { MerchantAdvancePanel } from "@/features/advances/merchant-advance";
import { MerchantEarlyPay } from "@/features/early-pay/merchant-early-pay";
import { PaidToPartner } from "@/features/merchants/paid-to-partner";
import { DuesPanel } from "@/features/payouts/dues-panel";
import { NewPayoutDialog } from "@/features/payouts/new-payout-dialog";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { balanceQuery, payoutsQuery } from "@/lib/money-queries";
import { merchantQuery, useMe } from "@/lib/queries";

/** حساب التاجر: ما يستحقه وأين هو، ودفعاته، ومتى يُدفع له */
export default function MerchantMoneyPage() {
  const me = useMe();
  const router = useRouter();
  const id = Number(useParams<{ id: string }>().id);
  const merchant = useQuery(merchantQuery(id)).data;
  const name = merchant?.name ?? "";
  const balance = useQuery(balanceQuery(id)).data;
  const [paying, setPaying] = useState(false);
  const openPayoutId = balance?.openPayoutId ?? null;
  const openPayout = (payoutId: number) => `/payouts?id=${payoutId}`;
  return (
    <Page
      title={`حساب ${name}`}
      back={{ href: `/merchants/${id}`, label: "رجوع إلى ملف التاجر" }}
      download={{ name: "merchant-money", filters: { id } }}
      actions={
        openPayoutId !== null ? (
          <ButtonLink href={openPayout(openPayoutId)}>دفعته المفتوحة</ButtonLink>
        ) : (
          can(me, "payouts.prepare") &&
          !balance?.payeeName && (
            <Button variant="gold" disabled={!balance?.available} onClick={() => setPaying(true)}>
              جهّز دفعة
            </Button>
          )
        )
      }
      header={
        balance && (
          <Headline
            value={formatNumber(balance.available)}
            label="جاهز للدفع الآن، د.ع"
            figures={[
              { label: "كل مستحقه", value: amountText(balance.due) },
              { label: "ينتظر وصول المال", value: amountText(balance.waiting) },
              ...(balance.reserved > 0
                ? [{ label: "محجوز في دفعة", value: formatNumber(balance.reserved) }]
                : []),
              ...(balance.held
                ? [{ label: "موقوف حتى تُحسم مشكلته", value: amountText(balance.held) }]
                : []),
              ...(balance.owes > 0
                ? [{ label: "عليه", value: formatNumber(balance.owes), isAlert: true }]
                : []),
              { label: "لم تُسلَّم بعد", value: formatNumber(balance.expected) },
            ]}
          />
        )
      }
    >
      <MerchantPayouts merchantId={id} />
      {merchant?.mergedInto ? (
        <Notice tone="neutral">
          ضُم إلى {merchant.mergedInto.name}، وما لم يُدفع هنا يخرج في دفعاته. ما دُفع قبل الضم كما هو.
        </Notice>
      ) : balance?.payeeName ? (
        <PaidToPartner merchantId={id} payeeName={balance.payeeName} />
      ) : (
        <>
          <MerchantEarlyPay merchantId={id} />
          <MerchantAdvancePanel merchantId={id} />
        </>
      )}
      <DuesPanel merchantId={id} />
      {paying && balance && (
        <NewPayoutDialog
          payee={{ merchantId: id, merchantName: name, available: balance.available }}
          onDone={(payoutId) => router.push(openPayout(payoutId))}
          onClose={() => setPaying(false)}
        />
      )}
    </Page>
  );
}

function MerchantPayouts({ merchantId }: { merchantId: number }) {
  const query = useInfiniteQuery(payoutsQuery({ merchantId }));
  const payouts = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (payouts.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>دفعاته</PanelTitle>
      <Rows>
        {payouts.map((payout) => (
          <Row
            key={payout.id}
            href={`/payouts?id=${payout.id}`}
            title={formatNumber(payout.amount)}
            detail={`${PAYOUT_STATUS_LABELS[payout.status]}، ${formatMoment(payout.paidAt ?? payout.createdAt)}`}
          />
        ))}
      </Rows>
      <LoadMore query={query} />
    </Panel>
  );
}

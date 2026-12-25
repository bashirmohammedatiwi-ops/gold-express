"use client";

import { agreementPeriod, rateDestination } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { Facts } from "@/components/facts";
import { Page } from "@/components/page";
import { Button, ListState, Notice, Panel, PanelTitle, Table, textLink } from "@/components/ui";
import { AgreementBadge } from "@/features/agreements/agreement-badge";
import { EndDialog } from "@/features/agreements/end-dialog";
import { ImpactPanel } from "@/features/agreements/impact-panel";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { agreementQuery } from "@/lib/queries";

export default function AgreementPage() {
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(agreementQuery(id));
  const [open, setOpen] = useState<"approve" | "reject" | "end">();
  const { data: agreement } = query;
  const back = { href: "/agreements", label: "رجوع إلى الأسعار المتفق عليها" };
  if (!agreement) {
    return (
      <Page title="سعر متفق عليه" back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { can: allowed, impact } = agreement;
  const close = () => setOpen(undefined);
  return (
    <Page
      title={`سعر ${agreement.storeName ?? agreement.merchantName}`}
      back={back}
      description={agreementPeriod(agreement)}
      download={{ name: "agreement", filters: { id: agreement.id } }}
      actions={
        <>
          <AgreementBadge state={agreement.state} />
          {allowed.reject && (
            <Button variant="secondary" onClick={() => setOpen("reject")}>
              رفض
            </Button>
          )}
          {allowed.approve && <Button onClick={() => setOpen("approve")}>موافقة</Button>}
          {allowed.end && (
            <Button variant="danger" onClick={() => setOpen("end")}>
              إنهاء
            </Button>
          )}
        </>
      }
    >
      {agreement.state === "pending" && !allowed.approve && (
        <Notice tone="warn">
          {impact.needsCompany
            ? "فيه سعر تحت الحد المسموح أو وجهة بلا حد، فينتظر موافقة الإدارة العامة."
            : "ينتظر موافقة شخص غير الذي أعدّه."}
        </Notice>
      )}
      {agreement.state === "awaiting_merchant" && (
        <Notice tone="warn">
          فيه رفع لسعر يدفعه التاجر اليوم، فلا يسري قبل أن يقبله بنفسه من تطبيقه أو برمز يصل هاتفه.
        </Notice>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <PanelTitle>الأسعار (د.ع)</PanelTitle>
            <Table head={["من", "إلى", "الأجرة"]}>
              {agreement.rates.map((rate) => (
                <tr
                  key={`${rate.originBranchId}:${rate.areaId}:${rate.governorate}:${rate.isCenter}`}
                >
                  <td>{rate.originBranchName ?? "كل الفروع"}</td>
                  <td>{rateDestination(rate)}</td>
                  <td className="font-semibold tabular-nums">{formatNumber(rate.fee)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
          <Panel>
            <PanelTitle>تفاصيل الاتفاق</PanelTitle>
            <Facts
              items={[
                [
                  "التاجر",
                  <Link
                    key="merchant"
                    href={`/merchants/${agreement.merchantId}`}
                    className={textLink}
                  >
                    {agreement.merchantName}
                  </Link>,
                ],
                ["يشمل", agreement.storeName ?? "كل متاجره"],
                [
                  "أجرة الراجع",
                  agreement.returnFee === null
                    ? "القاعدة العامة"
                    : formatMoney(agreement.returnFee),
                ],
                ["أساس التفاوض", agreement.reason],
                ["أعدّه", `${agreement.preparedByName}، ${formatDateTime(agreement.preparedAt)}`],
                [
                  "قرر فيه",
                  agreement.decidedByName && agreement.decidedAt
                    ? `${agreement.decidedByName}، ${formatDateTime(agreement.decidedAt)}`
                    : "لا أحد بعد",
                ],
                ["ملاحظة القرار", agreement.decisionNote],
              ]}
            />
          </Panel>
        </div>
        <ImpactPanel impact={impact} />
      </div>
      {(open === "approve" || open === "reject") && (
        <DecisionDialog
          path={`/agreements/${agreement.id}/decision`}
          subject="السعر"
          description={`سعر ${agreement.storeName ?? agreement.merchantName}، أعدّه ${agreement.preparedByName}`}
          effect={
            impact.raisedAreas > 0 || impact.raisesReturnFee
              ? "فيه رفع على التاجر، فبعد موافقتك ينتظر قبوله."
              : "يسري على الشحنات الجديدة فقط، وينهي الاتفاق السابق إن وُجد."
          }
          approve={open === "approve"}
          onClose={close}
        />
      )}
      {open === "end" && <EndDialog agreement={agreement} onClose={close} />}
    </Page>
  );
}

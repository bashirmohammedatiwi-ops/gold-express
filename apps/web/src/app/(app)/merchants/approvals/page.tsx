"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { Headline, ListState, Panel } from "@/components/ui";
import { ApprovalWork } from "@/features/merchants/approval-work";
import { formatNumber } from "@/lib/format";
import { MERCHANT_TABS } from "@/lib/nav-tabs";
import { merchantApprovalsQuery, useMe } from "@/lib/queries";

/** ما لا يسري في حساب التاجر قبل أن تتصل به الإدارة العامة وتكتب جوابه */
export default function MerchantApprovalsPage() {
  const me = useMe();
  const query = useQuery(merchantApprovalsQuery);
  const { activations = [], payees = [] } = query.data ?? {};
  const mayDecide = me.scope === "company" && can(me, "merchants.write");
  return (
    <Page
      title="تجار ينتظرون اتصالنا"
      description={
        mayDecide
          ? "اتصل برقم العقد وحده، ولو أعطاك الفرع رقماً غيره. ثم اكتب ما قاله التاجر."
          : "تتصل بهم الإدارة العامة. حتى ذلك لا يخرج مالهم."
      }
      header={
        <>
          <Headline
            value={formatNumber(activations.length + payees.length)}
            label="تنتظر اتصالاً"
            figures={[
              { label: "تفعيل حساب", value: formatNumber(activations.length) },
              { label: "تغيير من يستلم المال", value: formatNumber(payees.length) },
            ]}
          />
          <SectionTabs label="شاشات التجار" tabs={MERCHANT_TABS} />
        </>
      }
      download={{ name: "merchant-approvals" }}
    >
      {query.data && <ApprovalWork approvals={query.data} mayDecide={mayDecide} />}
      {activations.length + payees.length === 0 && (
        <Panel>
          <ListState query={query} empty emptyText="لا تاجر ينتظر اتصالاً." />
        </Panel>
      )}
    </Page>
  );
}

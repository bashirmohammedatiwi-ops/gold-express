"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CountedHeadline } from "@/components/counted-headline";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { ApprovalWork } from "@/features/merchants/approval-work";
import { formatNumber } from "@/lib/format";
import { merchantApprovalsQuery, useMe } from "@/lib/queries";

/** ما لا يسري في حساب التاجر قبل أن تتصل به الإدارة العامة وتكتب جوابه */
export default function MerchantApprovalsPage() {
  const me = useMe();
  const query = useQuery(merchantApprovalsQuery);
  const { activations = [], payees = [] } = query.data ?? {};
  const waiting = activations.length + payees.length;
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
        // حين لا ينتظر أحد تقولها البطاقة وحدها
        waiting > 0 && (
          <CountedHeadline
            count={waiting}
            noun="request"
            rest="بانتظار اتصالنا"
            figures={[
              { label: "تفعيل حساب", value: formatNumber(activations.length) },
              { label: "تغيير من يستلم المال", value: formatNumber(payees.length) },
            ]}
          />
        )
      }
      download={{ name: "merchant-approvals" }}
    >
      {query.data && <ApprovalWork approvals={query.data} mayDecide={mayDecide} />}
      {waiting === 0 && (
        <Panel>
          <ListState query={query} empty emptyText="لا تاجر ينتظر اتصالاً." />
        </Panel>
      )}
    </Page>
  );
}

"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { ButtonLink, ListState, Panel } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { chargeQuery } from "@/lib/work-queries";
import { ChargePanel } from "./charge-panel";

/** إجراء واحد. يفتحه من يقرر أو يستلم، ويفتحه صاحبه فيرى ما عليه وحقه في الرد */
export function ChargeWork({ id }: { id: number }) {
  const me = useMe();
  const query = useQuery(chargeQuery(id));
  const charge = query.data;
  const isMine = charge?.userId === me.id;
  const back = isMine
    ? { href: "/", label: "رجوع إلى الرئيسية" }
    : { href: "/charges", label: "رجوع إلى قائمة الخصم على موظف" };
  return (
    <Page
      narrow
      title={isMine ? "خصم مقترح عليك" : "خصم على موظف"}
      description={charge && `القضية ${charge.caseId}، ${charge.branchName ?? "الإدارة العامة"}`}
      back={back}
      {...(charge ? { download: { name: "charge", filters: { id } } } : {})}
    >
      {charge ? (
        <>
          <ChargePanel charge={charge} isMine={isMine} />
          {!isMine && can(me, "shipments.read") && (
            <ButtonLink href={`/cases/${charge.caseId}`} variant="secondary">
              افتح القضية وأدلتها
            </ButtonLink>
          )}
        </>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

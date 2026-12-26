"use client";

import type { PhoneClash } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { Badge, Button, ListState, Panel, Table } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { TEAM_TABS } from "@/lib/nav-tabs";
import { phoneClashesQuery } from "@/lib/queries";

/** أين أُريد إضافة الرقم، والجهة التي هو فيها الآن */
const describe = ({ side, merchantName, branchName }: PhoneClash) =>
  side === "staff"
    ? { wanted: `موظف عندنا${branchName ? ` في ${branchName}` : ""}`, now: "يعمل عند تاجر" }
    : { wanted: `فريق التاجر ${merchantName}`, now: "موظف عندنا" };
const EFFECTS: Record<PhoneClash["side"], string> = {
  staff: "يستطيع مديره إضافته الآن، ويبقى في فريق التاجر أيضاً.",
  merchant: "يستطيع هذا التاجر وحده إضافته الآن، ويبقى موظفاً عندنا أيضاً.",
};

/** موظف عندنا وعند تاجر في وقت واحد: لا يحدث بلا علم الإدارة العامة */
export default function SharedPhonesPage() {
  const query = useQuery(phoneClashesQuery);
  const [open, setOpen] = useState<{ clash: PhoneClash; approve: boolean }>();
  const clashes = query.data ?? [];
  return (
    <Page
      title="أرقام عند التجار"
      description="شخص يعمل عندنا وعند تاجر قد يرى شحنات التاجر ويغيّر ما يخصه. القرار للإدارة العامة."
      header={<SectionTabs label="الفريق" tabs={TEAM_TABS} />}
      download={{ name: "phone-clashes" }}
    >
      <Panel>
        {clashes.length > 0 && (
          <Table head={["الشخص", "الآن", "المطلوب", "من طلب", "القرار", ""]}>
            {clashes.map((clash) => (
              <ClashRow
                key={clash.id}
                clash={clash}
                onDecide={(approve) => setOpen({ clash, approve })}
              />
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={clashes.length === 0}
          emptyText="لا رقم مشترك بيننا وبين التجار."
        />
      </Panel>
      {open && (
        <DecisionDialog
          path={`/phone-clashes/${open.clash.id}/decision`}
          subject={`إضافة ${open.clash.fullName}`}
          description={`${describe(open.clash).now}. المطلوب: ${describe(open.clash).wanted}`}
          effect={EFFECTS[open.clash.side]}
          approve={open.approve}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Page>
  );
}

function ClashRow({
  clash,
  onDecide,
}: {
  clash: PhoneClash;
  onDecide: (approve: boolean) => void;
}) {
  const { wanted, now } = describe(clash);
  const isWaiting = clash.isAllowed === null;
  return (
    <tr>
      <td>
        <span className="block font-semibold">{clash.fullName}</span>
        <bdi dir="ltr" className="text-xs text-muted tabular-nums">
          {clash.phone}
        </bdi>
      </td>
      <td>{now}</td>
      <td>{wanted}</td>
      <td>
        {clash.askedByName}
        <span className="block text-xs text-muted">{formatMoment(clash.askedAt)}</span>
      </td>
      <td>
        {isWaiting ? (
          <Badge tone="warn">ينتظر قراراً</Badge>
        ) : (
          <>
            <Badge tone={clash.isAllowed ? "good" : "bad"}>
              {clash.isAllowed ? "مسموح" : "مرفوض"}
            </Badge>
            <span className="block text-xs text-muted">
              {clash.decidedByName}
              {clash.note && `: ${clash.note}`}
            </span>
          </>
        )}
      </td>
      <td className="text-end">
        {isWaiting ? (
          <span className="flex justify-end gap-2">
            <Button onClick={() => onDecide(true)}>السماح</Button>
            <Button variant="secondary" onClick={() => onDecide(false)}>
              رفض
            </Button>
          </span>
        ) : (
          <Button variant="quiet" onClick={() => onDecide(!clash.isAllowed)}>
            {clash.isAllowed ? "ارفضه الآن" : "اسمح به الآن"}
          </Button>
        )}
      </td>
    </tr>
  );
}

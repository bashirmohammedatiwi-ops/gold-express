"use client";

import { CASE_KIND_LABELS, type CaseDetail, type CompensationStep, problemOf } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Beside } from "@/components/beside";
import { Page } from "@/components/page";
import { PackedPhotos, PhotoStrip } from "@/components/photo-strip";
import { ListState, Panel, textLink, WorkPanel } from "@/components/ui";
import { ChargePanel } from "@/features/charges/charge-panel";
import { CompensationWork } from "@/features/compensations/compensation-work";
import { CaseReports } from "@/features/couriers/courier-reports";
import { ShipmentPickupChecks } from "@/features/handovers/shipment-pickup-checks";
import { CaseOpeningPanel, isAboutOpening } from "@/features/old-balances/case-opening-panel";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { useCaseActions } from "./case-actions";
import { AssignDialog } from "./case-dialogs";
import { CaseEvents, CaseFacts } from "./case-facts";
import { CaseSummary } from "./case-summary";
import { useCaseDetail } from "./use-case-detail";

const BACK = { href: "/cases", label: "رجوع إلى القضايا" };
/** ما ينتظر هذا المستخدم الآن. الاعتراض وحده ممكن، لا منتظر */
const PRESSING: readonly CompensationStep[] = ["approve", "accept", "take_back", "revise"];

/** قضية واحدة: ما المشكلة وموعدها وما يُفعل الآن. والتفاصيل عند الطلب */
export function CaseWork({ id }: { id: number }) {
  const { query, item, enabled, scope } = useCaseDetail(id);
  if (!item) {
    return (
      <Page narrow title={`القضية ${id}`} back={BACK}>
        <Panel>
          {enabled ? (
            <ListState query={query} empty={false} emptyText="" />
          ) : (
            <p role="alert" className="p-5">
              تعذّر التحقق من صلاحية قراءة القضية.
            </p>
          )}
        </Panel>
      </Page>
    );
  }
  return (
    <Page
      key={JSON.stringify([scope, id])}
      title={CASE_KIND_LABELS[item.kind]}
      description={`القضية ${item.id}، ${item.branchName ?? "الإدارة العامة"}`}
      back={BACK}
      download={{ name: "case", filters: { id } }}
    >
      <CaseContent item={item} />
    </Page>
  );
}

/** ما في القضية وما يُفعل فيها، في صفحتها أو بجانب قائمتها */
export function CaseContent({
  item,
  isBesideList = false,
}: {
  item: CaseDetail;
  isBesideList?: boolean;
}) {
  const me = useMe();
  const scope = useTicketScope();
  const claims = item.compensations.map((compensation) => (
    <CompensationWork key={compensation.id} compensation={compensation} />
  ));
  // ما ينتظر المستخدم في التعويض يسبق القضية نفسها، وله الزر الذهبي
  const claimFirst = item.compensations.some(({ steps }) =>
    steps.some((step) => PRESSING.includes(step)),
  );
  return (
    <>
      {claimFirst && claims}
      {/* لا يتبنّى الحوار المفتوح نسخة جديدة من الإسناد دون مراجعة الموظف. */}
      <CaseActionsPanel
        key={JSON.stringify([scope, item.id, item.isMine, item.steps.includes("assign")])}
        item={item}
        withGold={!isAboutOpening(item.kind)}
        isSecond={claimFirst}
        folds={isBesideList}
      />
      {isAboutOpening(item.kind) && <CaseOpeningPanel caseId={item.id} />}
      {["missing", "courier_in_danger", "cash_lost", "vehicle_broken"].includes(item.kind) && (
        <CaseReports caseId={item.id} closed={!!item.closedAt} />
      )}
      {item.shipment && <ShipmentPickupChecks number={item.shipment.number} />}
      {!claimFirst && claims}
      {item.charge && <ChargePanel charge={item.charge} isMine={item.charge.userId === me.id} />}
    </>
  );
}

interface PanelProps {
  item: CaseDetail;
  withGold: boolean;
  isSecond: boolean;
  folds: boolean;
}
function CaseActionsPanel(props: PanelProps) {
  const [assigning, setAssigning] = useState(false);
  return (
    <>
      <CasePanel
        {...props}
        key={props.item.events.at(-1)?.id}
        onAssign={() => setAssigning(true)}
      />
      {assigning && props.item.steps.includes("assign") && (
        <AssignDialog item={props.item} onClose={() => setAssigning(false)} />
      )}
    </>
  );
}
function CasePanel({
  item,
  withGold,
  isSecond,
  folds,
  onAssign,
}: PanelProps & { onAssign: () => void }) {
  const { closedAt } = item;
  const { main, more, dialog } = useCaseActions(item, { withGold, isSecond, onAssign });
  return (
    <Beside
      label="الأدلة وما حدث"
      folds={folds}
      details={
        <>
          <CaseFacts item={item} />
          <CaseEvents item={item} />
        </>
      }
    >
      {(folded) => (
        <WorkPanel actions={main} more={more}>
          <CaseSummary item={item} />
          <PhotoStrip photos={item.photos} />
          <PackedPhotos photos={item.packed} />
          {item.decisionNote && (
            <p className="wrap-anywhere">
              <b>القرار:</b> {item.decisionNote}
            </p>
          )}
          {!closedAt && <p className="text-muted">{problemOf(item.kind).guide}</p>}
          {item.goodsId !== null && (
            <Link href={`/company-goods/${item.goodsId}`} className={textLink}>
              افتح بضاعتها، صارت للشركة
            </Link>
          )}
          {folded}
          {dialog}
        </WorkPanel>
      )}
    </Beside>
  );
}

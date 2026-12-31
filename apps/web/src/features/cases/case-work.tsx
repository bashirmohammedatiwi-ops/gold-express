"use client";

import { CASE_KIND_LABELS, type CaseDetail, type CompensationStep, problemOf } from "@dahab/shared";
import dynamic from "next/dynamic";
import Link from "next/link";
import { memo, useCallback, useEffect, useState } from "react";
import { Beside } from "@/components/beside";
import { Page } from "@/components/page";
import { PackedPhotos, PhotoStrip } from "@/components/photo-strip";
import { ListState, Opening, Panel, textLink, WorkPanel } from "@/components/ui";
import { ChargePanel } from "@/features/charges/charge-panel";
import { CompensationWork } from "@/features/compensations/compensation-work";
import { CaseReports } from "@/features/couriers/courier-reports";
import { ShipmentPickupChecks } from "@/features/handovers/shipment-pickup-checks";
import { CaseOpeningPanel, isAboutOpening } from "@/features/old-balances/case-opening-panel";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { type DraftStep, useCaseActions } from "./case-actions";
import { CaseEvents, CaseFacts } from "./case-facts";
import { CaseSummary } from "./case-summary";
import { CaseWriting } from "./case-writing";
import { type CaseWritingState, useCaseDetail } from "./use-case-detail";

const AssignDialog = dynamic(() => import("./case-dialogs").then((module) => module.AssignDialog), {
  loading: Opening,
});

const BACK = { href: "/cases", label: "رجوع إلى القضايا" };
/** ما ينتظر هذا المستخدم الآن. الاعتراض وحده ممكن، لا منتظر */
const PRESSING: readonly CompensationStep[] = ["approve", "accept", "take_back", "revise"];

/** قضية واحدة: ما المشكلة وموعدها وما يُفعل الآن. والتفاصيل عند الطلب */
export function CaseWork({ id }: { id: number }) {
  const { query, item, enabled, scope, writing } = useCaseDetail(id);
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
      <CaseContent item={item} writing={writing} />
    </Page>
  );
}

/** ما في القضية وما يُفعل فيها، في صفحتها أو بجانب قائمتها */
export function CaseContent({
  item,
  isBesideList = false,
  writing,
}: {
  item: CaseDetail;
  isBesideList?: boolean;
  writing: CaseWritingState;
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
        writing={writing}
        scope={scope}
        key={JSON.stringify([scope, item.id, item.isMine])}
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
function CaseActionsPanel({
  writing,
  scope,
  ...props
}: PanelProps & { writing: CaseWritingState; scope: string }) {
  const [assigning, setAssigning] = useState(false);
  const { item } = props;
  const allowed = item.steps.includes("assign");
  useEffect(() => {
    if (!allowed) setAssigning(false);
  }, [allowed]);
  const { setDraft } = writing;
  const open = useCallback(
    (step: DraftStep) => {
      if (step === "assign") setAssigning(true);
      else
        setDraft({
          id: item.id,
          scope,
          isMine: item.isMine,
          ownerName: item.ownerName,
          assignmentId: item.events.findLast((event) => event.kind === "assigned")?.id ?? null,
          step,
          reviewed: item.events.at(-1)?.id ?? null,
          text: "",
          waitingFor: "",
          outcome: "",
        });
    },
    [item, scope, setDraft],
  );
  return (
    <>
      <CasePanel {...props} key={item.events.at(-1)?.id} onDraft={open} />
      {allowed && assigning && <AssignDialog item={item} onClose={() => setAssigning(false)} />}
      {writing.draft && (
        <CaseWriting
          key={writing.draft.step}
          draft={writing.draft}
          item={item}
          setDraft={writing.setDraft}
        />
      )}
    </>
  );
}
/** لا تعيد رسم الأدلة وسجل الأحداث مع كل حرف في المسودة. */
const CasePanel = memo(function CasePanel({
  item,
  withGold,
  isSecond,
  folds,
  onDraft,
}: PanelProps & { onDraft: (step: DraftStep) => void }) {
  const { closedAt } = item;
  const { main, more, dialog } = useCaseActions(item, { withGold, isSecond, onDraft });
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
});

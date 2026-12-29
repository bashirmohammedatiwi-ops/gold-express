"use client";

import {
  CASE_KIND_LABELS,
  type CaseDetail,
  type CompensationStep,
  problemOf,
  stageLabel,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Clock } from "lucide-react";
import Link from "next/link";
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
import { caseQuery } from "@/lib/work-queries";
import { useCaseActions } from "./case-actions";
import { CaseEvents, CaseFacts } from "./case-facts";
import { isLate, stateOf } from "./case-state";

const BACK = { href: "/cases", label: "رجوع إلى القضايا" };
/** ما ينتظر هذا المستخدم الآن. الاعتراض وحده ممكن، لا منتظر */
const PRESSING: readonly CompensationStep[] = ["approve", "accept", "take_back", "revise"];

/** قضية واحدة: ما المشكلة وموعدها وما يُفعل الآن. والتفاصيل عند الطلب */
export function CaseWork({ id }: { id: number }) {
  const query = useQuery(caseQuery(id));
  const { data: item } = query;
  if (!item) {
    return (
      <Page narrow title={`القضية ${id}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  return (
    <Page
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
      <CasePanel
        item={item}
        withGold={!isAboutOpening(item.kind)}
        isSecond={claimFirst}
        folds={isBesideList}
      />
      {isAboutOpening(item.kind) && <CaseOpeningPanel caseId={item.id} />}
      <CaseReports caseId={item.id} />
      {item.shipment && <ShipmentPickupChecks number={item.shipment.number} />}
      {!claimFirst && claims}
      {item.charge && <ChargePanel charge={item.charge} isMine={item.charge.userId === me.id} />}
    </>
  );
}

function CasePanel({
  item,
  withGold,
  isSecond,
  folds,
}: {
  item: CaseDetail;
  withGold: boolean;
  /** تعويضها ينتظر المستخدم فوقها: زراه وحدهما ظاهران، وأفعال القضية كلها عند الطلب */
  isSecond: boolean;
  folds: boolean;
}) {
  const { ownerName, isMine, closedAt } = item;
  const { main, more, dialog } = useCaseActions(item, { withGold, isSecond });
  const owner = isMine ? "عندك" : ownerName && `عند ${ownerName}`;
  const state = stageLabel(item);
  const where = [owner, state].filter(Boolean).join("، ");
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
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
            <p
              className={clsx("flex items-center gap-2 font-semibold", isLate(item) && "text-bad")}
            >
              <Clock aria-hidden className="size-4.5" />
              {stateOf(item)}
            </p>
            {!closedAt && <p className="text-muted">{where}</p>}
          </div>
          <p className="text-lg wrap-anywhere sm:text-xl">{item.note}</p>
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

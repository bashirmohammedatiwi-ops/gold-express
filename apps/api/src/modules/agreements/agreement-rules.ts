/** من يقرر في الاتفاق، وكيف يوصف في السجل */
import {
  type Agreement,
  type AgreementFile,
  type AgreementImpact,
  can,
  GOVERNORATES,
} from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import { zoneName } from "../areas/areas.service.ts";
import type { AgreementRow } from "./agreement-view.ts";

function describeRate(rate: Agreement["rates"][number]): string {
  const from = rate.originBranchName ?? "كل الفروع";
  const part = rate.areaName ?? (rate.isCenter === null ? null : zoneName(rate.isCenter));
  const to = rate.governorate
    ? [GOVERNORATES[rate.governorate], part].filter(Boolean).join("، ")
    : "كل المناطق";
  return `من ${from} إلى ${to}: ${rate.fee}`;
}

/** ما يظهر من الاتفاق في سجل التغييرات */
export const describeAgreement = (agreement: Agreement) => ({
  rates: agreement.rates.map(describeRate).join("\n"),
  returnFee: agreement.returnFee,
  effectiveFrom: agreement.startsAt,
  endsAt: agreement.endsAt,
  reason: agreement.reason,
});

/** ما يستطيعه المستخدم في هذا الاتفاق الآن */
export function rightsOn(
  actor: Actor,
  row: AgreementRow,
  merchantBranchId: number,
  impact: AgreementImpact,
): AgreementFile["can"] {
  const company = can(actor, "prices.write");
  const manages =
    company || (can(actor, "agreements.approve") && actor.branchId === merchantBranchId);
  const pending = row.status === "pending";
  return {
    approve:
      pending && actor.id !== row.preparedBy && (company || (manages && !impact.needsCompany)),
    // ومن أعدّه يستطيع سحبه
    reject: pending && (manages || actor.id === row.preparedBy),
    end: manages && row.status === "agreed" && row.endsAt === null,
  };
}

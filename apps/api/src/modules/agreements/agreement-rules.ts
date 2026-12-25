/** من يقرر في الاتفاق، وكيف يوصف في السجل */
import {
  type Agreement,
  type AgreementFile,
  type AgreementImpact,
  GOVERNORATES,
} from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import { zoneName } from "../areas/areas.service.ts";
import { decisionRights, managesPricesOf } from "../prices/approval.ts";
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
  const isPending = row.status === "pending";
  const { needsCompany } = impact;
  const { approve, reject } = decisionRights(actor, { ...row, merchantBranchId, needsCompany });
  return {
    approve: isPending && approve,
    reject: isPending && reject,
    end: row.status === "agreed" && row.endsAt === null && managesPricesOf(actor, merchantBranchId),
  };
}

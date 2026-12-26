/** ما يراه كل طرف: الفرع لا يرى رقم الدفتر قبل عدّه ولا أرقام الإدارة، والإدارة لا ترى أرقامه قبل أرقامها */
import {
  can,
  OPENING_CHECKS,
  type Opening,
  type OpeningCheckCode,
  type OpeningSummary,
} from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { checksOf, type OpeningState } from "./opening-state.ts";

export const summaryOf = (row: OpeningRecord, branchName: string): OpeningSummary => ({
  ...{ id: row.id, branchId: row.branchId, branchName, status: row.status },
  createdAt: row.createdAt.toISOString(),
  approvedAt: row.approvedAt?.toISOString() ?? null,
});

/** من الإدارة ولم تُدخل أرقامها بعد. رؤية أرقام الفرع قبلها تجعل المطابقة نقلاً عنه */
export const isBlind = (actor: Actor, { figuresBy }: OpeningRecord): boolean =>
  actor.scope === "company" && figuresBy === null;

/** صاحبه يراه من لحظته، وفرعه بعد الشهادة، والإدارة بعد أن تكتب رقم الدفتر وأرقامها */
export const seesCount = (
  actor: Actor,
  opening: OpeningRecord,
  { userId, witnessId, booked }: OpeningState["counts"][number],
): boolean =>
  actor.scope === "company"
    ? booked !== null && !isBlind(actor, opening)
    : userId === actor.id || witnessId !== null;

const detailed = ["scanned", "files", "merchants", "counted", "signed"];

export function viewFor(
  actor: Actor,
  state: OpeningState,
  { branchName, removedBefore }: Pick<Opening, "branchName" | "removedBefore">,
): Opening {
  const { opening, scans, newMerchants } = state;
  const isOffice = actor.scope === "company";
  const blind = isBlind(actor, opening);
  const checks = checksOf(state);
  return {
    ...summaryOf(opening, branchName),
    ...{ scans, newMerchants },
    files: state.files.map(({ kind, name, uploadedByName, uploadedAt, rows, refused }) => ({
      ...{ kind, name, uploadedByName, rows, refused },
      uploadedAt: uploadedAt.toISOString(),
    })),
    counts: state.counts.map((c) => {
      const isCounted = c.isCourier || c.witnessId !== null;
      return {
        ...{ userId: c.userId, userName: c.userName, isCourier: c.isCourier },
        ...{ witnessName: c.witnessName, isWritten: c.counted !== null, isCounted },
        isBooked: c.booked !== null,
        counted: seesCount(actor, state.opening, c) ? c.counted : null,
        booked: isOffice || isCounted ? c.booked : null,
        commission: c.commission,
      };
    }),
    removedBefore: isOffice ? removedBefore : null,
    // من يعدّ أو يشهد لا يرى ديون زملائه
    debts: (isOffice || can(actor, "openings.sign") ? state.debts : []).map(
      ({ id, userName, amount, instalment, reason, paper }) => ({
        ...{ id, userName, amount, instalment, reason, paper },
      }),
    ),
    figures: isOffice ? figuresOf(state) : null,
    calls: isOffice && !blind ? state.calls : [],
    missingDecision: opening.missingDecision,
    signedByName: opening.signedByName,
    approvedByName: opening.approvedByName,
    cancelReason: opening.cancelReason,
    checks: (Object.keys(OPENING_CHECKS) as OpeningCheckCode[]).map((code) => ({
      code,
      isOk: checks[code].isOk,
      // عدد الفروق والاتصالات للإدارة
      detail: isOffice || detailed.includes(code) ? checks[code].detail : null,
    })),
  };
}

function figuresOf({ opening, gaps }: OpeningState): Opening["figures"] {
  const { officeMerchants, officeHeld, figuresByName, hasOwnRecords, gapReasons } = opening;
  if (officeMerchants === null || officeHeld === null || figuresByName === null) return null;
  return {
    ...{ hasOwnRecords, byName: figuresByName, merchants: officeMerchants, held: officeHeld },
    gaps: gaps.map((gap) => ({
      ...gap,
      reason: gapReasons[gap.code]?.reason ?? null,
      document: gapReasons[gap.code]?.document ?? null,
    })),
  };
}

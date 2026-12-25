/** الاتفاق كما يراه المستخدم */
import type { Agreement, AgreementState, Governorate } from "@dahab/shared";
import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { agreementRates, agreements, areas, merchants, stores } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE } from "../../lib/page.ts";
import { branchNameOf, merchantsInScope } from "../../lib/scope.ts";

export type AgreementRow = typeof agreements.$inferSelect;

function stateOf(row: AgreementRow, now: Date): AgreementState {
  if (row.status !== "agreed") return row.status;
  if (row.endsAt !== null && row.endsAt <= now) return "ended";
  if (row.startsAt === null) throw new Error(`agreement ${row.id} is agreed without a start`);
  return row.startsAt > now ? "upcoming" : "active";
}

/** الأحدث أولاً. يقرأ صفاً زائداً على الدفعة ليعرف القارئ أن بعدها غيرها */
export async function selectAgreements(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  size = PAGE,
): Promise<Agreement[]> {
  const rows = await tx
    .select({
      agreement: agreements,
      merchantName: merchants.name,
      storeName: stores.name,
      branchName: branchNameOf(merchants.branchId),
    })
    .from(agreements)
    .innerJoin(merchants, eq(merchants.id, agreements.merchantId))
    .leftJoin(stores, eq(stores.id, agreements.storeId))
    .where(and(merchantsInScope(actor), where))
    .orderBy(desc(agreements.id))
    .limit(size + 1);
  if (rows.length === 0) return [];

  const ids = rows.map(({ agreement }) => agreement.id);
  const rates = await tx
    .select({
      agreementId: agreementRates.agreementId,
      originBranchId: agreementRates.originBranchId,
      originBranchName: branchNameOf(agreementRates.originBranchId),
      areaId: agreementRates.areaId,
      areaName: areas.name,
      governorate: sql<Governorate | null>`coalesce(${agreementRates.governorate}, ${areas.governorate})`,
      isCenter: agreementRates.isCenter,
      fee: agreementRates.fee,
    })
    .from(agreementRates)
    .leftJoin(areas, eq(areas.id, agreementRates.areaId))
    .where(inArray(agreementRates.agreementId, ids))
    .orderBy(asc(agreementRates.id));
  const now = new Date();
  return rows.map(({ agreement: row, ...names }) => ({
    id: row.id,
    merchantId: row.merchantId,
    storeId: row.storeId,
    ...names,
    state: stateOf(row, now),
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    returnFee: row.returnFee,
    reason: row.reason,
    rates: rates
      .filter(({ agreementId }) => agreementId === row.id)
      .map(({ agreementId: _, ...rate }) => rate),
    preparedByName: row.preparedByName,
    preparedAt: row.preparedAt.toISOString(),
    decidedByName: row.decidedByName,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
  }));
}

export async function getAgreement(tx: Tx, actor: Actor, id: number): Promise<Agreement> {
  const [agreement] = await selectAgreements(tx, actor, eq(agreements.id, id));
  if (!agreement) throw notFound("الاتفاق");
  return agreement;
}

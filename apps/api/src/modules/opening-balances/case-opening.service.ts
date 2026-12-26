/** ما تحتاجه الإدارة لتقرر في قضية رصيد قديم: ما قاله التاجر، أو سطر القطعة ومن عدّ صندوقه */
import type { CaseOpening } from "@dahab/shared";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cases, merchantDues, openingCounts, openingObjections } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { decisionsOf, openingOf, whyNot } from "./decision-rules.ts";

export class CaseOpenings {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, id: number): Promise<CaseOpening> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(cases)
        .where(and(casesInScope(actor), eq(cases.id, id)));
      const allowed = row && decisionsOf(row.kind);
      if (!allowed || row.merchantId === null) throw notFound("القضية");
      const { merchantId } = row;
      return elevated(tx, async () => {
        const opening = await openingOf(tx, row);
        const refusals = allowed.map((decision) => whyNot(actor, opening, decision));
        const isOpen = row.closedAt === null;
        return {
          merchantId,
          decisions: isOpen ? allowed.filter((_, i) => refusals[i] === null) : [],
          refusal: isOpen ? (refusals.find((why) => why !== null) ?? null) : null,
          objections: await objectionsOf(tx, id),
          parcel: await parcelOf(tx, id),
          boxes: await boxesOf(tx, opening.id),
        };
      });
    });
  }
}

const objectionsOf = (tx: Tx, caseId: number) =>
  tx
    .select({
      id: openingObjections.id,
      dueId: openingObjections.dueId,
      label: openingObjections.label,
      written: openingObjections.written,
      said: openingObjections.said,
      note: openingObjections.note,
      accepted: openingObjections.accepted,
    })
    .from(openingObjections)
    .where(eq(openingObjections.caseId, caseId))
    .orderBy(asc(openingObjections.id));

/** السطر الذي أوقفته القضية: الملف يقول إنها سُلّمت */
async function parcelOf(tx: Tx, caseId: number): Promise<CaseOpening["parcel"]> {
  const [due] = await tx
    .select({ oldNumber: merchantDues.oldNumber, cash: merchantDues.cash, fee: merchantDues.fee })
    .from(merchantDues)
    .where(eq(merchantDues.heldByCaseId, caseId))
    .limit(1);
  if (!due?.oldNumber) return null;
  return { oldNumber: due.oldNumber, cash: due.cash, fee: due.fee };
}

const boxesOf = (tx: Tx, openingId: number) =>
  tx
    .select({ id: openingCounts.userId, name: openingCounts.userName })
    .from(openingCounts)
    .where(and(eq(openingCounts.openingId, openingId), isNotNull(openingCounts.counted)))
    .orderBy(asc(openingCounts.userName));

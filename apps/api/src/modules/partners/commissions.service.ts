/** نصيب الشريك من أجورنا: يُعدّه موظف في الإدارة العامة، ويوافق عليه غيره */
import type {
  CommissionMonth,
  CommissionState,
  CommissionTerms,
  commissionBody,
  decisionBody,
  PartnerCommission,
  PartnerCommissions,
  WaitingCommission,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, isNull, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { merchantDues, merchants, partnerCommissions } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { assertCompany, merchantHere, view } from "./partners.service.ts";

type Row = typeof partnerCommissions.$inferSelect;
type Merchant = typeof merchants.$inferSelect;
/** أشهر كشف العمولة */
const MONTHS = 12;

export class CommissionsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, partnerId: number): Promise<PartnerCommissions> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantHere(tx, actor, partnerId);
      const rows = await commissionsOf(tx, partnerId);
      return {
        items: rows.map((row) => toCommission(actor, row)),
        months: await commissionMonths(tx, partnerId),
      };
    });
  }

  /** عند كل الشركاء. الموافقة للإدارة العامة وحدها، فلا ينتظر غيرها شيء */
  waiting(actor: Actor): Promise<WaitingCommission[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          id: partnerCommissions.id,
          partnerId: partnerCommissions.partnerId,
          partnerName: merchants.name,
          preparedBy: partnerCommissions.preparedBy,
        })
        .from(partnerCommissions)
        .innerJoin(merchants, eq(merchants.id, partnerCommissions.partnerId))
        .where(and(eq(partnerCommissions.status, "waiting"), inBranches(actor, merchants.branchId)))
        .orderBy(asc(partnerCommissions.id));
      return rows.map(({ preparedBy, ...row }) => ({ ...row, isMine: preparedBy === actor.id }));
    });
  }

  propose(
    actor: Actor,
    partnerId: number,
    { startsAt, ...terms }: z.output<typeof commissionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    assertCompany(actor);
    const starts = startsAt === null ? null : new Date(startsAt);
    if (starts !== null && starts < new Date()) {
      throw invalidField("startsAt", "تاريخ البداية لا يكون في الماضي");
    }
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, partnerId);
      if (!(await view(tx, partnerId))?.isActive) {
        throw new AppError(409, "not_a_partner", "العمولة لشريك يعمل");
      }
      await tx.insert(partnerCommissions).values({
        ...{ ...terms, partnerId, startsAt: starts },
        ...{ preparedBy: actor.id, preparedByName: actor.fullName },
      });
      await writeAudit(tx, meta, {
        ...about(actor, merchant),
        action: "partner.commission_proposed",
        after: {
          way: terms.way,
          share: terms.value,
          effectiveFrom: startsAt,
          reason: terms.reason,
        },
      });
    });
  }

  /** الموافقة تنهي السارية لحظة تبدأ الجديدة. ومن أعدّها يسحبها ولا يوافق عليها */
  decide(
    actor: Actor,
    { id: partnerId, commissionId }: { id: number; commissionId: number },
    { approve, note }: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    assertCompany(actor);
    if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, partnerId);
      const row = await hold(tx, partnerId, eq(partnerCommissions.id, commissionId));
      if (row.status !== "waiting") {
        throw new AppError(409, "already_decided", "سبق البت في هذه العمولة");
      }
      if (approve && row.preparedBy === actor.id) {
        throw forbidden("من أعدّ العمولة لا يوافق عليها");
      }
      const now = new Date();
      const startsAt = row.startsAt !== null && row.startsAt > now ? row.startsAt : now;
      if (approve) await endAt(tx, partnerId, startsAt);
      await tx
        .update(partnerCommissions)
        .set({
          ...(approve ? { status: "agreed", startsAt } : { status: "refused" }),
          ...{ decidedBy: actor.id, decidedByName: actor.fullName, decidedAt: now },
          decisionNote: note,
        })
        .where(eq(partnerCommissions.id, commissionId));
      await writeAudit(tx, meta, {
        ...about(actor, merchant),
        action: approve ? "partner.commission_approved" : "partner.commission_refused",
        after: {
          ...{ commissionWay: row.way, share: row.value, note },
          ...(approve && { effectiveFrom: startsAt.toISOString() }),
        },
      });
    });
  }

  /** ما أُنشئ قبل هذه اللحظة يبقى له نصيبه منه */
  end(actor: Actor, partnerId: number, note: string, meta: RequestMeta): Promise<void> {
    assertCompany(actor);
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, partnerId);
      const now = new Date();
      const ended = await endAt(tx, partnerId, now);
      if (ended === 0) throw new AppError(409, "already_ended", "لا عمولة سارية لهذا الشريك");
      await writeAudit(tx, meta, {
        ...about(actor, merchant),
        action: "partner.commission_ended",
        after: { endsAt: now.toISOString(), note },
      });
    });
  }
}

const about = (actor: Actor, { id, name, branchId }: Merchant) => ({
  ...{ actor, merchantId: id, branchId },
  entity: { id, label: name },
});

/** شخصان يقرران معاً: الثاني يرى ما قرره الأول */
async function hold(tx: Tx, partnerId: number, which: SQL): Promise<Row> {
  const [row] = await tx
    .select()
    .from(partnerCommissions)
    .where(and(eq(partnerCommissions.partnerId, partnerId), which))
    .for("update");
  if (!row) throw notFound("العمولة");
  return row;
}

/** السارية تنتهي هنا، وما كان سيبدأ بعدها لا يبدأ. يرجع كم أُنهي */
async function endAt(tx: Tx, partnerId: number, at: Date): Promise<number> {
  const { rowCount } = await tx
    .update(partnerCommissions)
    .set({
      endsAt: sql`greatest(${partnerCommissions.startsAt}, ${at.toISOString()}::timestamptz)`,
    })
    .where(
      and(
        eq(partnerCommissions.partnerId, partnerId),
        eq(partnerCommissions.status, "agreed"),
        or(
          isNull(partnerCommissions.endsAt),
          and(
            gt(partnerCommissions.endsAt, at),
            gt(partnerCommissions.endsAt, partnerCommissions.startsAt),
          ),
        ),
      ),
    );
  return rowCount ?? 0;
}

export const commissionsOf = (tx: Tx, partnerId: number, where?: SQL): Promise<Row[]> =>
  tx
    .select()
    .from(partnerCommissions)
    .where(and(eq(partnerCommissions.partnerId, partnerId), where))
    .orderBy(desc(partnerCommissions.id));

/** بيوم التسليم، والملغى بعد دفعه مخصوم من شهر إلغائه */
export async function commissionMonths(tx: Tx, partnerId: number): Promise<CommissionMonth[]> {
  const month = sql<string>`date_trunc('month', ${merchantDues.at}, 'Asia/Baghdad')`;
  const label = sql<string>`to_char(${month} at time zone 'Asia/Baghdad', 'YYYY-MM-DD')`;
  return tx
    .select({
      month: label,
      shipments: sql<number>`(count(*) filter (where ${merchantDues.amount} > 0)
        - count(*) filter (where ${merchantDues.amount} < 0))::int`,
      amount: sql<number>`sum(${merchantDues.amount})`.mapWith(Number),
    })
    .from(merchantDues)
    .where(
      and(
        eq(merchantDues.merchantId, partnerId),
        eq(merchantDues.kind, "partner_commission"),
        isNull(merchantDues.voidAt),
      ),
    )
    .groupBy(month)
    .orderBy(desc(month))
    .limit(MONTHS);
}

function stateOf({ status, startsAt, endsAt }: Row, now = new Date()): CommissionState {
  if (status !== "agreed") return status;
  if (startsAt === null) throw new Error("an agreed commission has no start");
  // ما أُوقف قبل أن يبدأ مدته صفر، ولو كان يومه بعد الآن
  if (endsAt !== null && (endsAt <= now || endsAt <= startsAt)) return "ended";
  return startsAt > now ? "upcoming" : "active";
}

export const toTerms = (row: Row): CommissionTerms => ({
  ...{ id: row.id, way: row.way, value: row.value, state: stateOf(row) },
  startsAt: row.startsAt?.toISOString() ?? null,
  endsAt: row.endsAt?.toISOString() ?? null,
});

const toCommission = (actor: Actor, row: Row): PartnerCommission => ({
  ...toTerms(row),
  ...{ reason: row.reason, decisionNote: row.decisionNote },
  ...{ preparedByName: row.preparedByName, preparedAt: row.preparedAt.toISOString() },
  ...{ decidedByName: row.decidedByName, decidedAt: row.decidedAt?.toISOString() ?? null },
  isMine: row.preparedBy === actor.id,
});

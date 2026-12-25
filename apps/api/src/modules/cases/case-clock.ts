/**
 * ما يفعله الوقت في القضايا: مهلة انتهت فتنتقل إلى من فوق صاحبها، وانتظار طال، وصاحب غادر،
 * وشحنة لم يمسحها أحد، ومفقودة انتهى البحث عنها، وتاجر لم يجب.
 * كل صف في معاملته ويُفحص بعد قفله، فلا يضر أن تعمل في أكثر من سيرفر.
 */
import {
  ESCALATION_LEVELS,
  FOUND_ANSWER_DAYS,
  INITIAL_WORK_RULES,
  TOP_LEVEL,
  WAITING_HOURS,
} from "@dahab/shared";
import { and, asc, eq, gt, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { cases, compensations, scans, shipments } from "../../db/schema/index.ts";
import { allOf, BATCH, drain } from "../../lib/in-turn.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import type { CompensationsService } from "../compensations/compensations.service.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { addEvent, handOver, lockCase, saveCase } from "./case-file.ts";
import { OWNER_LEFT, postFor } from "./case-owner.ts";
import { resumed } from "./case-steps.service.ts";
import { openShipmentCase } from "./shipment-cases.ts";

const HOUR = 3_600_000;

const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

export class CaseClock {
  readonly #db: Db;
  readonly #operations: OperationsService;
  readonly #compensations: CompensationsService;

  constructor(db: Db, operations: OperationsService, compensations: CompensationsService) {
    this.#db = db;
    this.#operations = operations;
    this.#compensations = compensations;
  }

  /** كل دقيقة */
  async tick(): Promise<void> {
    const waited = and(eq(cases.stage, "waiting"), lt(cases.waitingSince, ago(WAITING_HOURS)));
    const late = and(
      isNull(cases.closedAt),
      lt(cases.dueAt, new Date()),
      lt(cases.level, TOP_LEVEL),
      ne(cases.stage, "waiting"),
      ne(cases.stage, "decided"),
    );
    await allOf(
      () => this.#each(OWNER_LEFT, passToAnother),
      () => this.#each(waited, resumeWaiting),
      () => this.#each(late, escalate),
    );
  }

  /** كل ساعة: ما مدته أيام */
  async hourly(): Promise<void> {
    await allOf(
      () => this.#eachShipment(SILENT, reportSilent),
      () => this.#eachShipment(LATE_RETURN, reportLateReturn),
      () =>
        this.#eachShipment(SEARCHED_ENOUGH, (tx, row) =>
          this.#operations.declareLost(tx, row, "انتهت مدة البحث ولم تُمسح"),
        ),
      () =>
        drain(
          (after) => this.#unanswered(after),
          ({ id }) => this.#compensations.payUnanswered(id),
        ),
    );
  }

  /** كل قضية في معاملتها. ما تغيّر بعد أن قُرئ، أو أخذه سيرفر آخر، يُتخطى */
  #each(where: SQL | undefined, act: (tx: Tx, id: number) => Promise<void>): Promise<void> {
    return drain(
      (after) =>
        this.#db.asSystem((tx) =>
          tx
            .select({ id: cases.id })
            .from(cases)
            .where(and(where, gt(cases.id, after)))
            .orderBy(asc(cases.id))
            .limit(BATCH),
        ),
      ({ id }) =>
        this.#db.asSystem(async (tx) => {
          const [row] = await tx
            .select({ id: cases.id })
            .from(cases)
            .where(and(eq(cases.id, id), where))
            .for("update", { skipLocked: true });
          if (row) await act(tx, id);
        }),
    );
  }

  /** القفل لا يرى قضية فتحها سيرفر آخر قبله بلحظة، فيُفحص الشرط كله مرة ثانية بعده */
  #eachShipment(
    where: SQL | undefined,
    act: (tx: Tx, row: ShipmentRow) => Promise<unknown>,
  ): Promise<void> {
    return drain(
      (after) =>
        this.#db.asSystem((tx) =>
          tx
            .select({ id: shipments.id })
            .from(shipments)
            .where(and(where, gt(shipments.id, after)))
            .orderBy(asc(shipments.id))
            .limit(BATCH),
        ),
      ({ id }) =>
        this.#db.asSystem(async (tx) => {
          const isIt = eq(shipments.id, id);
          const [free] = await tx
            .select({ id: shipments.id })
            .from(shipments)
            .where(isIt)
            .for(SHIPMENT_LOCK, { skipLocked: true });
          if (!free) return;
          const [row] = await tx.select().from(shipments).where(and(isIt, where));
          if (row) await act(tx, row);
        }),
    );
  }

  #unanswered(after: number): Promise<{ id: number }[]> {
    return this.#db.asSystem((tx) =>
      tx
        .selectDistinct({ id: compensations.id })
        .from(compensations)
        .leftJoin(
          cases,
          and(
            eq(cases.shipmentId, compensations.shipmentId),
            eq(cases.kind, "found_after_payment"),
            isNull(cases.closedAt),
          ),
        )
        .where(
          and(
            gt(compensations.id, after),
            or(
              and(
                eq(compensations.status, "approved"),
                lt(compensations.payBy, new Date()),
                isNull(cases.id),
              ),
              and(
                sql`${compensations.status} in ('approved', 'paid')`,
                lt(cases.openedAt, ago(FOUND_ANSWER_DAYS * 24)),
              ),
            ),
          ),
        )
        .orderBy(asc(compensations.id))
        .limit(BATCH),
    );
  }
}

const IN_OUR_HANDS = sql`${shipments.status} in ('at_warehouse', 'in_transit')`;
const IS_WITH_US = sql`${shipments.status} in
  ('picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`;

const hasNoOpen = (kind: "missing" | "late_return") =>
  sql`not exists (select 1 from ${cases} where ${cases.shipmentId} = ${shipments.id}
    and ${cases.kind} = ${kind} and ${cases.closedAt} is null)`;

/** رقم فرع الشحنة إن كان له، ثم رقم الشركة، ثم الأولي */
const ruleOf = (rule: "silentHours" | "lateReturnDays" | "lossHours") =>
  sql<number>`coalesce(
    (select (w.rules ->> ${rule})::int from work_rules w where w.branch_id = ${shipments.currentBranchId}),
    (select (w.rules ->> ${rule})::int from work_rules w where w.branch_id is null),
    ${INITIAL_WORK_RULES[rule]}::int)`;

/** في مخزن أو رحلة، ولم يمسحها أحد منذ المدة. ما مع المندوب يحكمه مسح الإقفال */
const SILENT = and(
  IN_OUR_HANDS,
  sql`${shipments.statusChangedAt} < now() - make_interval(hours => ${ruleOf("silentHours")})`,
  sql`not exists (select 1 from ${scans} where ${scans.shipmentId} = ${shipments.id}
    and ${scans.refusal} is null
    and ${scans.at} > now() - make_interval(hours => ${ruleOf("silentHours")}))`,
  hasNoOpen("missing"),
);
const LATE_RETURN = and(
  IN_OUR_HANDS,
  eq(shipments.direction, "return"),
  sql`(select max(e.at) from shipment_events e
    where e.shipment_id = ${shipments.id} and e.type = 'confirm_return')
    < now() - make_interval(days => ${ruleOf("lateReturnDays")})`,
  hasNoOpen("missing"),
  hasNoOpen("late_return"),
);
/** العد من فتح القضية، ولا توقفه عطلة ولا موظف */
const SEARCHED_ENOUGH = and(
  IS_WITH_US,
  sql`exists (select 1 from ${cases} where ${cases.shipmentId} = ${shipments.id}
    and ${cases.kind} = 'missing' and ${cases.closedAt} is null
    and ${cases.openedAt} < now() - make_interval(hours => ${ruleOf("lossHours")}))`,
);

async function reportSilent(tx: Tx, row: ShipmentRow): Promise<void> {
  const { rules } = await workplaceOf(tx, row.currentBranchId);
  const note = `${rules.silentHours} ساعة بلا أي مسح`;
  await openShipmentCase(tx, row, { kind: "missing", actor: null, note });
}

async function reportLateReturn(tx: Tx, row: ShipmentRow): Promise<void> {
  const note = "تأكد راجعها ولم تصل تاجرها ضمن المدة";
  await openShipmentCase(tx, row, { kind: "late_return", actor: null, note });
}

async function resumeWaiting(tx: Tx, id: number): Promise<void> {
  await saveCase(tx, id, resumed(await lockCase(tx, id)));
  await addEvent(tx, id, "waited_long", null);
}

async function escalate(tx: Tx, id: number): Promise<void> {
  const row = await lockCase(tx, id);
  const post = await postFor(tx, {
    kind: row.kind,
    branchId: row.branchId,
    level: row.level + 1,
    except: [row.heldById, row.openedBy],
    ...(row.stage === "deciding" && { permission: "cases.decide" as const }),
  });
  await handOver(tx, row, post);
  const to = [ESCALATION_LEVELS[post.level], post.ownerName].filter(Boolean).join("، ");
  await addEvent(tx, id, "escalated", null, to);
}

async function passToAnother(tx: Tx, id: number): Promise<void> {
  const row = await lockCase(tx, id);
  const post = await postFor(tx, {
    kind: row.kind,
    branchId: row.branchId,
    level: row.level,
    except: [row.heldById, row.ownerId],
  });
  await handOver(tx, row, post, row.dueAt);
  await addEvent(tx, id, "assigned", null, post.ownerName);
}

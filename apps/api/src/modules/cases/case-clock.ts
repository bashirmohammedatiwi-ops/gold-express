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
import { and, asc, eq, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { cases, compensations, scans, shipments } from "../../db/schema/index.ts";
import type { CompensationsService } from "../compensations/compensations.service.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { addEvent, handOver, lockCase, saveCase } from "./case-file.ts";
import { OWNER_LEFT, postFor } from "./case-owner.ts";
import { resumed } from "./case-steps.service.ts";
import { openShipmentCase } from "./shipment-cases.ts";

/** ما يُعالج في كل دورة. الباقي في التي بعدها */
const BATCH = 200;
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
    await this.#each(await this.#casesWhere(OWNER_LEFT), OWNER_LEFT, passToAnother);
    const waited = and(eq(cases.stage, "waiting"), lt(cases.waitingSince, ago(WAITING_HOURS)));
    await this.#each(await this.#casesWhere(waited), waited, async (tx, id) => {
      await saveCase(tx, id, resumed(await lockCase(tx, id)));
      await addEvent(tx, id, "waited_long", null);
    });
    const late = and(
      isNull(cases.closedAt),
      lt(cases.dueAt, new Date()),
      lt(cases.level, TOP_LEVEL),
      ne(cases.stage, "waiting"),
      ne(cases.stage, "decided"),
    );
    await this.#each(await this.#casesWhere(late), late, escalate);
  }

  /** كل ساعة: ما مدته أيام */
  async hourly(): Promise<void> {
    for (const { id, note } of await this.#silent()) {
      await this.#forShipment(id, async (tx, row) => {
        await openShipmentCase(tx, row, { kind: "missing", actor: null, note });
      });
    }
    for (const { id } of await this.#lateReturns()) {
      await this.#forShipment(id, async (tx, row) => {
        const note = "تأكد راجعها ولم تصل تاجرها ضمن المدة";
        await openShipmentCase(tx, row, { kind: "late_return", actor: null, note });
      });
    }
    for (const { id } of await this.#searchedEnough()) {
      await this.#forShipment(id, (tx, row) =>
        this.#operations.declareLost(tx, row, "انتهت مدة البحث ولم تُمسح"),
      );
    }
    for (const id of await this.#unanswered()) await this.#compensations.payUnanswered(id);
  }

  #casesWhere(where: SQL | undefined): Promise<{ id: number }[]> {
    return this.#db.asSystem((tx) =>
      tx.select({ id: cases.id }).from(cases).where(where).orderBy(asc(cases.dueAt)).limit(BATCH),
    );
  }

  /** كل قضية في معاملتها. ما تغيّر بعد أن قُرئ، أو أخذه سيرفر آخر، يُتخطى */
  async #each(
    found: { id: number }[],
    still: SQL | undefined,
    act: (tx: Tx, id: number) => Promise<void>,
  ): Promise<void> {
    for (const { id } of found) {
      await this.#db.asSystem(async (tx) => {
        const [row] = await tx
          .select({ id: cases.id })
          .from(cases)
          .where(and(eq(cases.id, id), still))
          .for("update", { skipLocked: true });
        if (row) await act(tx, id);
      });
    }
  }

  async #forShipment(id: number, act: (tx: Tx, row: ShipmentRow) => Promise<void>) {
    await this.#db.asSystem(async (tx) => {
      const [row] = await tx
        .select()
        .from(shipments)
        .where(and(eq(shipments.id, id), IS_WITH_US))
        .for(SHIPMENT_LOCK, { skipLocked: true });
      if (row) await act(tx, row);
    });
  }

  /** في مخزن أو رحلة، ولم يمسحها أحد منذ المدة. ما مع المندوب يحكمه مسح الإقفال */
  #silent() {
    const hours = ruleOf("silentHours");
    return this.#db.asSystem((tx) =>
      tx
        .select({ id: shipments.id, note: sql<string>`${hours} || ' ساعة بلا أي مسح'` })
        .from(shipments)
        .where(
          and(
            sql`${shipments.status} in ('at_warehouse', 'in_transit')`,
            sql`${shipments.statusChangedAt} < now() - make_interval(hours => ${hours})`,
            sql`not exists (select 1 from ${scans} where ${scans.shipmentId} = ${shipments.id}
              and ${scans.refusal} is null
              and ${scans.at} > now() - make_interval(hours => ${hours}))`,
            hasNoOpen("missing"),
          ),
        )
        .orderBy(asc(shipments.id))
        .limit(BATCH),
    );
  }

  #lateReturns() {
    return this.#db.asSystem((tx) =>
      tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(
          and(
            sql`${shipments.status} in ('at_warehouse', 'in_transit')`,
            eq(shipments.direction, "return"),
            sql`(select max(e.at) from shipment_events e
              where e.shipment_id = ${shipments.id} and e.type = 'confirm_return')
              < now() - make_interval(days => ${ruleOf("lateReturnDays")})`,
            hasNoOpen("missing"),
            hasNoOpen("late_return"),
          ),
        )
        .orderBy(asc(shipments.id))
        .limit(BATCH),
    );
  }

  /** العد من فتح القضية، ولا توقفه عطلة ولا موظف */
  #searchedEnough() {
    return this.#db.asSystem((tx) =>
      tx
        .select({ id: shipments.id })
        .from(cases)
        .innerJoin(shipments, eq(shipments.id, cases.shipmentId))
        .where(
          and(
            eq(cases.kind, "missing"),
            isNull(cases.closedAt),
            IS_WITH_US,
            sql`${cases.openedAt} < now() - make_interval(hours => ${ruleOf("lossHours")})`,
          ),
        )
        .orderBy(asc(shipments.id))
        .limit(BATCH),
    );
  }

  async #unanswered(): Promise<number[]> {
    const rows = await this.#db.asSystem((tx) =>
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
        )
        .limit(BATCH),
    );
    return rows.map(({ id }) => id);
  }
}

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

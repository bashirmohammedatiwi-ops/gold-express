/** بلاغ المندوب يفتح قضيته فوراً، والفرع يرد عليه من شاشته */
import {
  COURIER_REPORT_LABELS,
  type CourierReport,
  type CourierReportKind,
  type courierReportBody,
  type courierReportsQuery,
  formatMoney,
  type OwnReport,
  WAITING_REPORTS,
} from "@dahab/shared";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, cases, courierReports, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { addEvent, lockCase, openCase, saveCase } from "../cases/case-file.ts";
import { openAbout } from "../cases/cash-cases.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import { type CourierAtWork, lockCourier } from "../courier-days/held.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { lockShipment } from "../shipments/shipment-row.ts";

type Report = z.output<typeof courierReportBody>;
type Row = typeof courierReports.$inferSelect;

/** ما يراه المشرف في مرة واحدة */
const MOST = 100;
/** لم يرد عليه أحد، وقضيته ما زالت مفتوحة أو لم تُفتح */
export const IS_WAITING = and(
  isNull(courierReports.answeredAt),
  or(
    isNull(courierReports.caseId),
    and(
      inArray(courierReports.kind, WAITING_REPORTS),
      sql`exists (select 1 from ${cases}
        where ${cases.id} = ${courierReports.caseId} and ${cases.closedAt} is null)`,
    ),
  ),
);

export class CourierReportsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  /** البلاغ نفسه يصل مرة ثانية ومعه الموقع، فيُكمّل الأول */
  receive(actor: Actor, report: Report): Promise<OwnReport> {
    return this.#db.asActor(actor, async (tx) => {
      const known = await this.#known(tx, actor, report);
      if (known) return viewOwn(known);
      const lost = report.kind === "lost" ? await this.#lose(tx, actor, report) : null;
      const courier = await lockCourier(tx, actor.id);
      // أرسله هاتفه مرتين معاً: الثاني انتظر الأول عند القفل
      const twin = await this.#known(tx, actor, report);
      if (twin) return viewOwn(twin);
      const { requestId, kind, number = null, amount = null, place = null } = report;
      const inserted = await tx
        .insert(courierReports)
        .values({
          ...{ requestId, kind, number, amount, place, lat: report.lat, lng: report.lng },
          ...{ courierId: actor.id, courierName: actor.fullName, branchId: courier.branchId },
          caseId: kind === "lost" ? lost : await openFor(tx, actor, courier, report),
          happenedAt: happenedAt(report),
        })
        .returning();
      return viewOwn(onlyRow(inserted));
    });
  }

  async #known(tx: Tx, actor: Actor, { requestId, lat, lng }: Report): Promise<Row | null> {
    const mine = and(
      eq(courierReports.requestId, requestId),
      eq(courierReports.courierId, actor.id),
    );
    if (lat !== undefined) {
      // البلاغ لا يغيّره صاحبه، والموقع وحده يُضاف إليه
      await elevated(tx, () =>
        tx
          .update(courierReports)
          .set({ lat, lng })
          .where(and(mine, isNull(courierReports.lat))),
      );
    }
    const [row] = await tx.select().from(courierReports).where(mine);
    return row ?? null;
  }

  /** null إذا لم تعد معه أو انتهت. البلاغ يبقى، والمشرف يسأله عنها */
  async #lose(tx: Tx, actor: Actor, { number = "" }: Report): Promise<number | null> {
    try {
      const row = await lockShipment(tx, actor, number);
      const [open] = await openCasesOf(tx, row.id, ["missing"]);
      if (open) return open.id;
      const note = "بلّغ المندوب من هاتفه أنه فقدها";
      await this.#operations.apply(tx, actor, row, { operation: "report_missing", note });
      const [opened] = await openCasesOf(tx, row.id, ["missing"]);
      return opened?.id ?? null;
    } catch (error) {
      if (error instanceof AppError) return null;
      throw error;
    }
  }

  list(actor: Actor, query: z.output<typeof courierReportsQuery>): Promise<CourierReport[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ row: courierReports, phone: users.phone, branchName: branches.name })
        .from(courierReports)
        .innerJoin(users, eq(users.id, courierReports.courierId))
        .innerJoin(branches, eq(branches.id, courierReports.branchId))
        .where(
          and(
            inBranches(actor, courierReports.branchId),
            query.branchId ? eq(courierReports.branchId, query.branchId) : undefined,
            query.caseId ? eq(courierReports.caseId, query.caseId) : IS_WAITING,
          ),
        )
        // لا يحجب تراكم البلاغات الأقدم خطراً جديداً. سجل القضية يبقى بترتيب الوصول.
        .orderBy(
          ...(query.caseId ? [] : [desc(eq(courierReports.kind, "danger"))]),
          asc(courierReports.id),
        )
        .limit(MOST);
      return rows.map(({ row, phone, branchName }) => ({
        ...viewBoth(row),
        ...{ id: row.id, courierId: row.courierId, courierName: row.courierName },
        ...{ courierPhone: phone, branchId: row.branchId, branchName },
        ...{ place: row.place, lat: row.lat, lng: row.lng },
        answeredAt: row.answeredAt?.toISOString() ?? null,
      }));
    });
  }

  /** يقرؤه المندوب في هاتفه، ويبقى في سجل القضية */
  answer(actor: Actor, id: number, answer: string, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const eligible = and(
        eq(courierReports.id, id),
        IS_WAITING,
        ne(courierReports.courierId, actor.id),
        inBranches(actor, courierReports.branchId),
      );
      const [report] = await tx
        .select({ caseId: courierReports.caseId })
        .from(courierReports)
        .where(eligible);
      if (!report) throw notFound("البلاغ");
      // إغلاق القضية والرد يمرّان بالقفل نفسه. نعيد فحص انتظار البلاغ عند الكتابة.
      if (report.caseId !== null && (await lockCase(tx, report.caseId)).closedAt)
        throw notFound("البلاغ");
      const [row] = await tx
        .update(courierReports)
        .set({
          answer,
          answeredAt: new Date(),
          answeredBy: actor.id,
          answeredByName: actor.fullName,
        })
        .where(eligible)
        .returning();
      if (!row) throw notFound("البلاغ");
      if (row.caseId !== null) await addEvent(tx, row.caseId, "note", actor, `رد عليه: ${answer}`);
      await writeAudit(tx, meta, {
        actor,
        action: "courier.report_answered",
        entity: { id: row.courierId, label: row.courierName },
        branchId: row.branchId,
        after: { report: COURIER_REPORT_LABELS[row.kind], answer },
      });
    });
  }
}

/** ساعة الهاتف قد تكون خطأ، فيُحسب كم مضى على الضغط بها هي */
const happenedAt = ({ at, sentAt }: Report): Date =>
  new Date(Date.now() - Math.max(0, Date.parse(sentAt) - Date.parse(at)));

type AboutCourier = Exclude<CourierReportKind, "lost">;
const CASE_OF = {
  danger: "courier_in_danger",
  cash: "cash_lost",
  vehicle: "vehicle_broken",
} as const satisfies Record<AboutCourier, string>;

/** قضية واحدة مفتوحة من كل نوع لكل مندوب، وما يبلّغه بعدها يُكتب فيها */
async function openFor(
  tx: Tx,
  actor: Actor,
  courier: CourierAtWork,
  { kind, amount: value = 0, place }: Report,
): Promise<number> {
  const caseKind = CASE_OF[kind as AboutCourier];
  const note = noteOf(kind, value, place ?? null);
  const [open] = await openAbout(tx, courier.id, caseKind);
  if (open) {
    await addEvent(tx, open.id, "note", actor, note);
    if (value > 0) await saveCase(tx, open.id, { value: open.value + value });
    return open.id;
  }
  return openCase(tx, {
    ...{ kind: caseKind, branchId: courier.branchId, value, note, actor },
    holder: { id: courier.id, name: courier.fullName },
  });
}

const noteOf = (kind: CourierReportKind, value: number, place: string | null): string =>
  [
    `بلّغ من هاتفه: ${COURIER_REPORT_LABELS[kind]}`,
    value > 0 && `نحو ${formatMoney(value)}`,
    place && `آخر مكان كان معه: ${place}`,
  ]
    .filter(Boolean)
    .join("، ");

/** بلاغات يومه وما ينتظر، وأجوبة آخر 24 ساعة حتى قبل بدء يومه أو لبلاغ أقدم. */
export async function reportsOf(tx: Tx, { id, branchId, day }: CourierAtWork) {
  // يفهم الهاتف بلاغ الخطر أو التعطل بلا جواب على أنه انتظار. لا يظهر إلا عبر IS_WAITING.
  const today = day
    ? and(
        gte(courierReports.receivedAt, day.startedAt),
        or(isNotNull(courierReports.answeredAt), notInArray(courierReports.kind, WAITING_REPORTS)),
      )
    : undefined;
  // قضيته لا يقرؤها هو، وحالها يقول هل ما زال ينتظر
  const rows = await elevated(tx, () =>
    tx
      .select()
      .from(courierReports)
      .where(
        and(
          eq(courierReports.courierId, id),
          eq(courierReports.branchId, branchId),
          or(today, IS_WAITING, sql`${courierReports.answeredAt} >= now() - interval '24 hours'`),
        ),
      )
      // الرد الجديد على بلاغ قديم يسبق البلاغات التي وصلتنا قبل الرد.
      .orderBy(
        desc(sql`greatest(${courierReports.receivedAt}, ${courierReports.answeredAt})`),
        desc(courierReports.id),
      )
      .limit(MOST),
  );
  return rows.map(viewOwn);
}

const viewBoth = (row: Row) => ({
  ...{ requestId: row.requestId, kind: row.kind, at: row.happenedAt.toISOString() },
  ...{ number: row.number, amount: row.amount, caseId: row.caseId },
  ...{ answer: row.answer, answeredByName: row.answeredByName },
});
const viewOwn = (row: Row): OwnReport => ({ ...viewBoth(row), hasLocation: row.lat !== null });

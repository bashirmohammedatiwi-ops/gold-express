/** العمل على القضية: بلاغ جديد، وملاحظة، وانتظار، وتحويل، وطلب قرار، وإغلاق */
import {
  type AuditAction,
  type CasePerson,
  type CaseStepBody,
  can,
  type caseReportBody,
  problemOf,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { branches, caseEvents, cases, merchants, roles, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { colleaguesWhere } from "../../lib/colleagues.ts";
import { colleaguesInScope, worksInBranch } from "../../lib/covers.ts";
import { AppError, caseAlreadyOpen, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { findPerson } from "../../lib/people.ts";
import { roleHas } from "../../lib/roles.ts";
import { branchesInScope, escapeLike, merchantsInScope, usersInScope } from "../../lib/scope.ts";
import { claimsOf } from "../compensations/claims.ts";
import { branchName } from "../organization/branches.service.ts";
import { lockShipment } from "../shipments/shipment-row.ts";
import {
  addEvent,
  type CaseRow,
  caseClosed,
  closeCase,
  handOver,
  lockCase,
  NOT_WAITING,
  openCase,
  saveCase,
} from "./case-file.ts";
import { postFor } from "./case-owner.ts";
import { CASE_ACCESS, canWorkOnCase, casesInScope, mayAssign, stepsFor } from "./case-rules.ts";
import { priorReport, rememberReport } from "./report-request.ts";
import { openCasesOf, openShipmentCase } from "./shipment-cases.ts";

type Report = z.output<typeof caseReportBody>;
type Step<S extends CaseStepBody["step"]> = Extract<CaseStepBody, { step: S }>;

export class CaseStepsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async report(actor: Actor, body: Report, meta: RequestMeta): Promise<number> {
    return (await this.reportReceipt(actor, body, meta)).id;
  }

  reportReceipt(actor: Actor, body: Report, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      if (body.expectedUserId !== undefined && body.expectedUserId !== actor.id)
        throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح البلاغ من جديد.");
      const receipt = async (id: number) => {
        const visible =
          can(actor, "shipments.read") &&
          (await tx.$count(cases, and(eq(cases.id, id), casesInScope(actor))));
        return visible ? { id } : { id, restricted: true };
      };
      const previous = await priorReport(tx, actor, body);
      if (previous !== undefined) return receipt(previous);
      const id = await openReported(tx, actor, body, "manual");
      const place = await rememberReport(tx, actor, body, id);
      await writeAudit(tx, meta, {
        actor,
        action: "case.opened",
        entity: { id, label: problemOf(body.kind).label },
        ...place,
      });
      return receipt(id);
    });
  }

  step(actor: Actor, id: number, input: CaseStepBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      if (!canWorkOnCase(actor)) throw forbidden();
      const { row, lastEventId } = await lockVisible(
        tx,
        actor,
        id,
        input.expectedEventId !== undefined,
      );
      // التوقعات تخص الشاشة ولا تدخل في سجل القضية أو التدقيق.
      const { expectedUserId, expectedIsMine, expectedEventId, ...body } = input;
      if (expectedUserId !== undefined && expectedUserId !== actor.id)
        throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح القضية من جديد.");
      if (expectedIsMine !== undefined && expectedIsMine !== (row.ownerId === actor.id))
        throw new AppError(409, "case_changed", "تغيّر إسناد القضية. راجعها قبل المتابعة.");
      if (expectedEventId !== undefined && expectedEventId !== lastEventId)
        throw new AppError(409, "case_changed", "تغيّر سجل القضية. راجعه قبل المتابعة.");
      // نقرأ التعويضات فقط لما يعتمد عليها، وبدونها لا تُتاح خطوتا الإغلاق وإعادة الفتح.
      const claims =
        body.step === "close" || body.step === "reopen" ? await claimsOf(tx, id) : null;
      const allowed = stepsFor(actor, row, claims);
      if (!allowed.includes(body.step)) {
        if (row.closedAt) throw caseClosed();
        throw forbidden("هذه الخطوة ليست لك في هذه القضية");
      }
      await take(tx, actor, row, body);
      const action = AUDITED[body.step];
      if (!action) return;
      await writeAudit(tx, meta, {
        actor,
        action,
        entity: { id, label: problemOf(row.kind).label },
        branchId: row.branchId,
        isPrivate: row.isPrivate,
        after: { ...body },
      });
    });
  }

  /** من يصلح أن تُحوّل إليه: من يعمل على القضايا في مكانها */
  colleagues(actor: Actor, id: number, q?: string, selectedId?: string): Promise<CasePerson[]> {
    return this.#db.asActor(actor, async (tx) => {
      if (!canWorkOnCase(actor)) throw forbidden();
      const [row] = await tx
        .select()
        .from(cases)
        .where(and(eq(cases.id, id), casesInScope(actor)));
      if (!row) throw notFound("القضية");
      if (!mayAssign(actor, row)) throw forbidden("لا يمكنك تحويل هذه القضية الآن");
      return colleaguesWhere(tx, canOwn(actor, row), q, selectedId);
    });
  }

  /** البلاغ مقيد بنطاق الشخص الأصلي كما في personOf. التحميل يشمل التغطية ويستثني صاحبه. */
  people(actor: Actor, q: string, purpose?: "charge", offset = 0): Promise<CasePerson[]> {
    if (purpose === "charge" && !can(actor, "differences.decide")) throw forbidden();
    const eligible =
      purpose === "charge"
        ? and(colleaguesInScope(actor), ne(users.id, actor.id))
        : usersInScope(actor);
    const name = escapeLike(q);
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({ id: users.id, name: users.fullName, role: roles.label })
        .from(users)
        .innerJoin(roles, eq(roles.key, users.role))
        .where(and(eligible, users.isActive, ilike(users.fullName, `%${name}%`)))
        // الاسم الحرفي أولاً، ثم المعرّف يفصل الأسماء المتماثلة بين الصفحات.
        .orderBy(
          desc(sql`lower(${users.fullName}) = lower(${q})`),
          asc(users.fullName),
          asc(users.id),
        )
        .limit(MOST_FOUND)
        .offset(offset),
    );
  }
}

const MOST_FOUND = 8;

/** ما يدخل سجل التغييرات. البقية في سجل القضية وحده */
const AUDITED: Partial<Record<CaseStepBody["step"], AuditAction>> = {
  assign: "case.assigned",
  close: "case.closed",
  reopen: "case.reopened",
};

// فتح ملف القضية يتطلب القراءة والعمل عليها يتطلب صلاحية القضايا في الدور نفسه.

/** من ترى قاعدته القضية أيضاً، حتى لا تُحوّل إلى من لا يفتحها */
const canOwn = (actor: Actor, { branchId, otherBranchId, isPrivate, heldById, ownerId }: CaseRow) =>
  and(
    colleaguesInScope(actor),
    users.isActive,
    ne(users.id, actor.id),
    ownerId === null ? undefined : ne(users.id, ownerId),
    heldById === null ? undefined : ne(users.id, heldById),
    or(
      and(eq(users.scope, "company"), roleHas(users.role, CASE_ACCESS)),
      isPrivate || branchId === null ? undefined : worksInBranch(branchId, ...CASE_ACCESS),
      isPrivate || otherBranchId === null
        ? undefined
        : worksInBranch(otherBranchId, ...CASE_ACCESS),
      isPrivate || (branchId === null && otherBranchId === null)
        ? undefined
        : and(
            eq(users.scope, "region"),
            roleHas(users.role, CASE_ACCESS),
            inArray(
              users.regionId,
              sql`(select ${branches.regionId} from ${branches} where ${branches.id} in (${branchId}::int,${otherBranchId}::int))`,
            ),
          ),
    ),
  );

async function lockVisible(tx: Tx, actor: Actor, id: number, checkEvent: boolean) {
  const visible = and(eq(cases.id, id), casesInScope(actor));
  if (!(await tx.$count(cases, visible))) throw notFound("القضية");
  const row = await lockCase(tx, id);
  // القفل بصلاحية النظام. نعيد التحقق بصلاحية الموظف بعد انتظار أي كاتب آخر.
  const [current] = await tx
    .select({
      lastEventId: checkEvent
        ? sql<number | null>`(select ${caseEvents.id} from ${caseEvents}
        where ${caseEvents.caseId} = ${id} order by ${caseEvents.id} desc limit 1)`
        : sql<null>`null`,
    })
    .from(cases)
    .where(visible);
  if (!current) throw notFound("القضية");
  return { row, lastEventId: current.lastEventId };
}

/** بلاغ موظف، أو تذكرة دعم صارت قضية */
export async function openReported(
  tx: Tx,
  actor: Actor,
  body: Report,
  source: "manual" | "ticket" = "ticket",
): Promise<number> {
  const { kind, number, note, value } = body;
  const { about, label } = problemOf(kind);
  // تحويل التذكرة يحتفظ بسياقها، أما البلاغ اليدوي فلا نتجاهل اختياراً صريحاً فيه.
  if (source === "manual") {
    // «مشكلة أخرى» قد تكون عامة أو تخص شحنة بعينها وتمنع بيع بضاعتها.
    if (number !== null && about !== "shipment" && kind !== "other")
      throw invalidField("number", "نوع المشكلة لا يتطلب شحنة");
    if (body.courierId !== null && about !== "courier")
      throw invalidField("courierId", "نوع المشكلة لا يخص شخصاً");
    if (body.merchantId !== null && about !== "merchant")
      throw invalidField("merchantId", "نوع المشكلة لا يخص تاجراً");
    if (number !== null && value !== 0) throw invalidField("value", "تُحسب القيمة من الشحنة");
  }
  if (number) {
    const row = await lockShipment(tx, actor, number);
    if (source === "manual")
      await reportBranch(
        tx,
        actor,
        body.branchId,
        actor.branchId ?? row.nextBranchId ?? row.currentBranchId,
        true,
      );
    return openShipmentCase(tx, row, { kind, actor, note, branchId: actor.branchId });
  }
  if (about === "shipment") throw invalidField("number", `اكتب رقم الشحنة، فالقضية «${label}»`);
  const merchant = await merchantOf(tx, actor, body);
  const person = await personOf(tx, actor, body);
  const branchId = actor.branchId ?? person?.branchId ?? merchant?.branchId ?? body.branchId;
  if (source === "manual") await reportBranch(tx, actor, body.branchId, branchId);
  else if (branchId !== null) await branchName(tx, branchId);
  return openCase(tx, {
    kind,
    branchId,
    merchantId: merchant?.id ?? null,
    holder: person && { id: person.id, name: person.fullName },
    isAboutManager: person?.isManager ?? false,
    value,
    note,
    actor,
  });
}

async function reportBranch(
  tx: Tx,
  actor: Actor,
  chosen: number | null,
  actual: number | null,
  shipment = false,
) {
  if (chosen !== null && chosen !== actual)
    throw invalidField("branchId", "الفرع المختار لا يطابق فرع البلاغ");
  if (actual === null) {
    if (actor.scope !== "company") throw invalidField("branchId", "اختر فرعاً من نطاقك");
    return;
  }
  if (actual === actor.branchId) return;
  if (!(await tx.$count(branches, and(eq(branches.id, actual), branchesInScope(actor))))) {
    if (shipment) throw invalidField("number", "فرع متابعة الشحنة خارج نطاق البلاغات المتاح لك.");
    throw invalidField("branchId", "اختر فرعاً من نطاقك");
  }
}

async function merchantOf(tx: Tx, actor: Actor, { kind, merchantId }: Report) {
  if (merchantId === null) {
    if (problemOf(kind).about === "merchant") throw invalidField("merchantId", "اختر التاجر");
    return undefined;
  }
  const [merchant] = await tx
    .select({ id: merchants.id, branchId: merchants.branchId })
    .from(merchants)
    .where(and(eq(merchants.id, merchantId), merchantsInScope(actor)));
  if (!merchant) throw invalidField("merchantId", "اختر تاجراً من فروعك");
  return merchant;
}

/** من عليه الشكوى أو من أصابه الحادث: مندوب أو موظف */
async function personOf(tx: Tx, actor: Actor, { kind, courierId }: Report) {
  if (courierId === null) {
    if (problemOf(kind).about === "courier") throw invalidField("courierId", "اختر من تخصه");
    return undefined;
  }
  const person = await findPerson(tx, courierId, usersInScope(actor));
  if (!person) throw invalidField("courierId", "اختر شخصاً يعمل في فروعك");
  return person;
}

async function take(tx: Tx, actor: Actor, row: CaseRow, body: CaseStepBody): Promise<void> {
  switch (body.step) {
    case "note":
      return addEvent(tx, row.id, "note", actor, body.note);
    case "take":
      await saveCase(tx, row.id, { ownerId: actor.id, ownerName: actor.fullName, ...started(row) });
      return addEvent(tx, row.id, "take", actor);
    case "wait":
      await saveCase(tx, row.id, {
        stage: "waiting",
        waitingFor: body.waitingFor,
        waitingSince: new Date(),
      });
      return addEvent(tx, row.id, "wait", actor, body.note);
    case "resume":
      await saveCase(tx, row.id, resumed(row));
      return addEvent(tx, row.id, "resume", actor, body.note);
    case "ask_decision":
      return askDecision(tx, actor, row, body.note);
    case "assign":
      return assign(tx, actor, row, body);
    case "close":
      return closeCase(tx, row, { outcome: body.outcome, actor, note: body.note });
    case "reopen":
      return reopen(tx, actor, row, body.note);
  }
}

const started = ({ stage }: CaseRow) =>
  stage === "open" ? ({ stage: "investigating" } as const) : {};

/** ما انتظرناه من غيرنا لا يُحسب من مهلة صاحبها */
export function resumed({ dueAt, waitingSince }: CaseRow) {
  const waited = waitingSince === null ? 0 : Date.now() - waitingSince.getTime();
  return {
    ...NOT_WAITING,
    stage: "investigating",
    dueAt: new Date(dueAt.getTime() + waited),
  } as const;
}

async function askDecision(tx: Tx, actor: Actor, row: CaseRow, note: string): Promise<void> {
  const post = await elevated(tx, () =>
    postFor(tx, {
      kind: row.kind,
      branchId: row.branchId,
      level: Math.min(TOP_LEVEL, row.level + 1),
      except: [actor.id, row.heldById, row.openedBy],
    }),
  );
  await handOver(tx, row, post);
  await saveCase(tx, row.id, { ...NOT_WAITING, stage: "deciding" });
  await addEvent(tx, row.id, "ask_decision", actor, note);
}

async function assign(tx: Tx, actor: Actor, row: CaseRow, { ownerId, note }: Step<"assign">) {
  const [owner] = await tx
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(and(eq(users.id, ownerId), canOwn(actor, row)));
  if (!owner) throw invalidField("ownerId", "اختر من يعمل على القضايا في هذا الفرع");
  await saveCase(tx, row.id, {
    ownerId: owner.id,
    ownerName: owner.fullName,
    ...started(row),
  });
  await addEvent(tx, row.id, "assign", actor, `${owner.fullName}: ${note}`);
}

export async function reopen(tx: Tx, actor: Actor, row: CaseRow, note: string): Promise<void> {
  if (row.shipmentId !== null) {
    const [open] = await openCasesOf(tx, row.shipmentId, [row.kind]);
    if (open) throw caseAlreadyOpen();
  }
  const post = await elevated(tx, () =>
    postFor(tx, { ...row, level: Math.max(1, row.level), except: [row.heldById, row.closedBy] }),
  );
  await saveCase(tx, row.id, {
    stage: "investigating",
    outcome: null,
    closedAt: null,
    closedBy: null,
    decisionNote: null,
  });
  await handOver(tx, row, post);
  await addEvent(tx, row.id, "reopen", actor, note);
}

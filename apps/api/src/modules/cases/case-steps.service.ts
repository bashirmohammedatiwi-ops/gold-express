/** العمل على القضية: بلاغ جديد، وملاحظة، وانتظار، وتحويل، وطلب قرار، وإغلاق */
import {
  type AuditAction,
  type CasePerson,
  type CaseStepBody,
  type caseReportBody,
  problemOf,
  TOP_LEVEL,
} from "@dahab/shared";
import { and, asc, eq, ilike, inArray, ne, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { branches, cases, merchants, roles, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { holdersOf } from "../../lib/roles.ts";
import { escapeLike, merchantsInScope, usersInScope } from "../../lib/scope.ts";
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
import { casesInScope, stepsFor } from "./case-rules.ts";
import { openCasesOf, openShipmentCase } from "./shipment-cases.ts";

type Report = z.output<typeof caseReportBody>;
type Step<S extends CaseStepBody["step"]> = Extract<CaseStepBody, { step: S }>;

export class CaseStepsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  report(actor: Actor, body: Report, meta: RequestMeta): Promise<number> {
    return this.#db.asActor(actor, async (tx) => {
      const id = await openReported(tx, actor, body);
      await writeAudit(tx, meta, {
        actor,
        action: "case.opened",
        entity: { id, label: problemOf(body.kind).label },
        branchId: actor.branchId ?? body.branchId,
        after: { note: body.note },
      });
      return id;
    });
  }

  step(actor: Actor, id: number, body: CaseStepBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockVisible(tx, actor, id);
      const allowed = stepsFor(actor, row, await claimsOf(tx, id));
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
        after: { ...body },
      });
    });
  }

  /** من يصلح أن تُحوّل إليه: من يعمل على القضايا في مكانها */
  colleagues(actor: Actor, id: number): Promise<CasePerson[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(cases)
        .where(and(eq(cases.id, id), casesInScope(actor)));
      if (!row) throw notFound("القضية");
      return peopleWhere(tx, actor, canOwn(row), MOST_COLLEAGUES);
    });
  }

  /** من تخصه الشكوى أو الحادث، بالاسم */
  people(actor: Actor, q: string): Promise<CasePerson[]> {
    return this.#db.asActor(actor, (tx) =>
      peopleWhere(
        tx,
        actor,
        and(users.isActive, eq(roles.isStaff, true), ilike(users.fullName, `%${escapeLike(q)}%`)),
        MOST_FOUND,
      ),
    );
  }
}

const MOST_COLLEAGUES = 200;
const MOST_FOUND = 8;
const peopleWhere = (tx: Tx, actor: Actor, where: SQL | undefined, limit: number) =>
  tx
    .select({ id: users.id, name: users.fullName, role: roles.label })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(and(usersInScope(actor), where))
    .orderBy(asc(users.fullName))
    .limit(limit);

/** ما يدخل سجل التغييرات. البقية في سجل القضية وحده */
const AUDITED: Partial<Record<CaseStepBody["step"], AuditAction>> = {
  assign: "case.assigned",
  close: "case.closed",
  reopen: "case.reopened",
};

/** من ترى قاعدته القضية أيضاً، حتى لا تُحوّل إلى من لا يفتحها */
const canOwn = ({ branchId, otherBranchId, isPrivate, heldById }: CaseRow) =>
  and(
    users.isActive,
    holdersOf("cases.work"),
    heldById === null ? undefined : ne(users.id, heldById),
    isPrivate
      ? eq(users.scope, "company")
      : or(
          eq(users.scope, "company"),
          branchId === null ? undefined : eq(users.branchId, branchId),
          otherBranchId === null ? undefined : eq(users.branchId, otherBranchId),
          branchId === null
            ? undefined
            : inArray(
                users.regionId,
                sql`(select ${branches.regionId} from ${branches} where ${branches.id} = ${branchId})`,
              ),
        ),
  );

async function lockVisible(tx: Tx, actor: Actor, id: number): Promise<CaseRow> {
  const [seen] = await tx
    .select({ id: cases.id })
    .from(cases)
    .where(and(eq(cases.id, id), casesInScope(actor)));
  if (!seen) throw notFound("القضية");
  return lockCase(tx, id);
}

/** بلاغ موظف، أو تذكرة دعم صارت قضية */
export async function openReported(tx: Tx, actor: Actor, body: Report): Promise<number> {
  const { kind, number, note, value } = body;
  const { about, label } = problemOf(kind);
  if (number) {
    const row = await lockShipment(tx, actor, number);
    return openShipmentCase(tx, row, { kind, actor, note, branchId: actor.branchId });
  }
  if (about === "shipment") throw invalidField("number", `اكتب رقم الشحنة، فالقضية «${label}»`);
  const merchant = await merchantOf(tx, actor, body);
  const person = await personOf(tx, actor, body);
  const branchId = actor.branchId ?? person?.branchId ?? merchant?.branchId ?? body.branchId;
  if (branchId !== null) await branchName(tx, branchId);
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
  const [person] = await tx
    .select({
      id: users.id,
      fullName: users.fullName,
      branchId: users.branchId,
      isManager: holdersOf("cases.decide").mapWith(Boolean),
    })
    .from(users)
    .where(and(eq(users.id, courierId), usersInScope(actor)));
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
    .where(and(eq(users.id, ownerId), usersInScope(actor), canOwn(row)));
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
    if (open) throw new AppError(409, "already_reported", `لها قضية مفتوحة رقمها ${open.id}`);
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

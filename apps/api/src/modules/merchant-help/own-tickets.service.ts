/** طلبات التاجر من تطبيقه: يبلّغ عن مشكلة، ويرد علينا، ويؤكد أنها انتهت أو يفتحها من جديد */
import {
  mayReport,
  type OwnProblemBody,
  type OwnProblemSent,
  type OwnTicket,
  type OwnTicketList,
  type OwnTicketStepBody,
  ownProblemOf,
  type ownTicketListQuery,
  REPORTS_PER_DAY,
} from "@dahab/shared";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { shipments, tickets } from "../../db/schema/index.ts";
import { type RequestMeta, signerOf } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { loadWorker } from "../merchant-team/places.ts";
import { attachPhotos } from "../photos/photo-links.ts";
import { ownStepsFor, saidBefore, takeOwnerStep } from "../tickets/owner-steps.ts";
import { noticeRepeated } from "../tickets/repeated.ts";
import { lockTicket, type TicketRow } from "../tickets/ticket-file.ts";
import { isPersonal, openFor, readReport, sameOpen, titleOf } from "./own-problem.ts";
import { ticketsOfMember, ticketsWhere, toOwnRow, toOwnTicket } from "./own-ticket-view.ts";

import { shipmentProblems } from "./shipment-help.ts";

export class OwnTicketsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    member: Member,
    { number, cursor }: z.output<typeof ownTicketListQuery>,
    size = PAGE,
  ): Promise<OwnTicketList> {
    return this.#db.asMember(member, async (tx) => {
      const where = and(
        cursor ? lt(tickets.id, cursor) : undefined,
        number ? eq(tickets.shipmentId, await shipmentIdOf(tx, number)) : undefined,
      );
      const found = await ticketsWhere(tx, member, where, size + 1);
      return pageOf(found.map(toOwnRow), ({ id }) => id, size);
    });
  }

  get(member: Member, id: number): Promise<OwnTicket> {
    return this.#db.asMember(member, (tx) => find(tx, member, id));
  }

  report(
    member: Member,
    body: OwnProblemBody,
    meta: RequestMeta,
    statusChangedAt?: string,
  ): Promise<OwnProblemSent> {
    return this.#db.asMember(member, async (tx) => {
      const now = await elevated(tx, () => loadWorker(tx, member.id));
      if (!now || !mayReport(now, body.problem)) {
        throw forbidden("هذه المشكلة يبلّغ عنها صاحب الحساب أو من فُتحت له");
      }
      // بلاغاته واحداً بعد آخر، فالطلب المعاد في اللحظة نفسها يجد الأول
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('own_reports'), ${member.id}::int)`,
      );
      const report = await readReport(tx, member, body);
      const { topic } = ownProblemOf(body.problem);
      const sent = await sentAs(tx, member, body.requestId);
      if (sent) {
        // عدّل كلامه قبل أن يعيد. لا نفتح ثانية، ولا نقول «وصل» لكلام لم نحفظه
        if (sent.text !== report.text) throw reused();
        return { isNew: true, ticket: await find(tx, member, sent.id) };
      }
      // ترسل شاشة الشحنة وقت آخر حركة رأتها. لا نرفض إعادة محاولة نجحت قبل تغيّر الحالة.
      const { shipment } = report;
      if (
        statusChangedAt &&
        (!shipment ||
          shipment.statusChangedAt.getTime() !== Date.parse(statusChangedAt) ||
          !shipmentProblems(shipment.status, shipment.direction === "return", true).includes(
            body.problem,
          ))
      ) {
        throw new AppError(
          409,
          "shipment_changed",
          "تغيّرت الشحنة. راجع حالتها واختر السبب من جديد",
        );
      }
      const same = await sameOpen(tx, member, topic, report);
      if (same) {
        await attachPhotos(tx, member, same, body.photoIds);
        return { isNew: false, ticket: await find(tx, member, same) };
      }
      await assertNotFlooding(tx, member);
      const opened = await openFor(tx, member, body, report);
      if (!opened) throw reused();
      await attachPhotos(tx, member, opened.id, body.photoIds);
      await noticeRepeated(tx, opened);
      await writeAudit(tx, meta, {
        ...bySelf(member, opened),
        action: "ticket.opened",
        entity: { id: opened.id, label: titleOf(topic) },
      });
      return { isNew: true, ticket: await find(tx, member, opened.id) };
    });
  }

  step(member: Member, id: number, body: OwnTicketStepBody, meta: RequestMeta): Promise<OwnTicket> {
    return this.#db.asMember(member, async (tx) => {
      const [seen] = await tx
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.id, id), ticketsOfMember(member)));
      if (!seen) throw notFound("الطلب");
      const row = await lockTicket(tx, id);
      if (!(await saidBefore(tx, signerOf(member), id, body))) {
        if (!ownStepsFor(row).includes(body.step)) {
          throw new AppError(409, "ticket_moved", "تغيّر هذا الطلب. افتحه من جديد لترى أين وصل");
        }
        await takeOwnerStep(tx, signerOf(member), row, body);
        if (body.step === "reopen") {
          await writeAudit(tx, meta, {
            ...bySelf(member, row),
            action: "ticket.reopened",
            entity: { id, label: titleOf(row.topic) },
          });
        }
      }
      // خارج الشرط: كتب النص نفسه مرتين، ومع الثانية صورة جديدة
      if (body.step === "answer") await attachPhotos(tx, member, id, body.photoIds);
      return find(tx, member, id);
    });
  }
}

async function sentAs(tx: Tx, member: Member, requestId: string) {
  const [row] = await tx
    .select({ id: tickets.id, text: tickets.text })
    .from(tickets)
    .where(and(eq(tickets.requestId, requestId), eq(tickets.openedByMember, member.id)));
  return row;
}
const reused = () =>
  new AppError(
    409,
    "request_reused",
    "وصلت رسالتك الأولى، فافتح رسائلك وأضف إليها ما غيّرته. وإذا كانت هذه غيرها فأرسلها مرة ثانية",
  );

export async function assertNotFlooding(tx: Tx, member: Member): Promise<void> {
  const today = and(
    eq(tickets.openedByMember, member.id),
    gt(tickets.openedAt, sql`now() - interval '24 hours'`),
  );
  if ((await tx.$count(tickets, today)) < REPORTS_PER_DAY) return;
  throw new AppError(
    429,
    "many_reports",
    `أرسلت ${REPORTS_PER_DAY} بلاغاً اليوم. اكتب الجديد داخل طلب مفتوح، أو اتصل بنا`,
  );
}

const shipmentIdOf = async (tx: Tx, number: string): Promise<number> => {
  const [row] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(eq(shipments.number, number));
  return row?.id ?? 0;
};

async function find(tx: Tx, member: Member, id: number): Promise<OwnTicket> {
  const [found] = await ticketsWhere(tx, member, eq(tickets.id, id), 1);
  if (!found) throw notFound("الطلب");
  return toOwnTicket(tx, found);
}

/** الشكوى لا تظهر في سجل فريقه، فقد يقرؤه من لا يحق له أن يعرف بها */
const bySelf = (member: Member, row: TicketRow) => {
  const isHidden = isPersonal(row.topic);
  return {
    actor: null,
    member,
    branchId: row.branchId,
    isPrivate: isHidden,
    ...(isHidden ? {} : { merchantId: member.merchantId }),
  };
};

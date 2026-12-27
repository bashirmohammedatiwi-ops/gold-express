/** ما طلبه الزبون عن رقمه، من تذكرته: إخفاء عنوانه، وتصحيح تقييمه */
import {
  CUSTOMER_REQUESTS,
  type CustomerPrivacy,
  type CustomerRequest,
  can,
  type customerRequestBody,
  maskPhone,
} from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { customerPrivacy, scoreExclusions, shipments, tickets } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import type { PhoneMarks } from "../customers/phone-marks.ts";
import { addEvent, type TicketRow } from "../tickets/ticket-file.ts";
import { ticketsInScope } from "../tickets/ticket-rules.ts";

/** ما يعيده كل طلب. ظهور المقابل بين الأزرار يعني أن المطلوب حاصل */
const REVERSED_BY: Record<CustomerRequest, CustomerRequest | null> = {
  hide_address: "show_address",
  show_address: "hide_address",
  exclude_result: "include_result",
  include_result: "exclude_result",
  restart_score: null,
};

export class CustomerRequestsService {
  readonly #db: Db;
  readonly #marks: PhoneMarks;

  constructor(db: Db, marks: PhoneMarks) {
    this.#db = db;
    this.#marks = marks;
  }

  get(actor: Actor, ticketId: number): Promise<CustomerPrivacy> {
    return this.#db.asActor(actor, async (tx) =>
      this.#read(tx, actor, await customerTicket(tx, actor, ticketId)),
    );
  }

  carryOut(
    actor: Actor,
    ticketId: number,
    { request, note }: z.output<typeof customerRequestBody>,
    meta: RequestMeta,
  ): Promise<CustomerPrivacy> {
    return this.#db.asActor(actor, async (tx) => {
      const ticket = await customerTicket(tx, actor, ticketId);
      const now = await this.#read(tx, actor, ticket);
      const reversedBy = REVERSED_BY[request];
      // ضغطة ثانية، أو زميل سبقه: المطلوب حاصل، ولا يُكتب مرتين
      if (reversedBy && now.requests.includes(reversedBy)) return now;
      if (!now.requests.includes(request)) throw forbidden("لا يمكن هذا في هذه التذكرة الآن");
      await this.#apply(tx, ticket, request);
      await elevated(tx, () =>
        addEvent(tx, ticket.id, "note", actor, `${CUSTOMER_REQUESTS[request]}: ${note}`),
      );
      await writeAudit(tx, meta, {
        actor,
        action: "customer.requested",
        entity: { id: ticket.id, label: maskPhone(ticket.phone) },
        branchId: ticket.branchId,
        after: { request: CUSTOMER_REQUESTS[request], note },
      });
      return this.#read(tx, actor, ticket);
    });
  }

  async #read(tx: Tx, actor: Actor, ticket: TicketRow): Promise<CustomerPrivacy> {
    const asked = await tx
      .select()
      .from(customerPrivacy)
      .where(inArray(customerPrivacy.phoneFingerprint, this.#marks.every(ticket.phone)));
    const hidesAddress = asked.some((row) => row.hidesAddress);
    const starts = asked.flatMap(({ scoreFrom }) => (scoreFrom ? [scoreFrom.toISOString()] : []));
    const isAboutHim = await isHisShipment(tx, ticket);
    const isExcluded =
      ticket.shipmentId !== null &&
      (await tx.$count(scoreExclusions, eq(scoreExclusions.shipmentId, ticket.shipmentId))) > 0;
    const requests: CustomerRequest[] = [];
    if (ticket.closedAt === null) {
      requests.push(hidesAddress ? "show_address" : "hide_address");
      // الدرجة تُبنى على شهادة غيره، فلا يغيّرها من يرد على المكالمة وحده
      if (can(actor, "cases.decide")) {
        requests.push("restart_score");
        if (isAboutHim) requests.push(isExcluded ? "include_result" : "exclude_result");
      }
    }
    return { hidesAddress, scoreFrom: starts.sort().at(-1) ?? null, isExcluded, requests };
  }

  async #apply(tx: Tx, ticket: TicketRow, request: CustomerRequest): Promise<void> {
    if (request === "exclude_result" || request === "include_result") {
      const { shipmentId } = ticket;
      if (shipmentId === null) throw new Error(`ticket ${ticket.id} has no shipment`);
      if (request === "exclude_result") {
        await tx
          .insert(scoreExclusions)
          .values({ shipmentId, ticketId: ticket.id })
          .onConflictDoNothing();
      } else {
        await tx.delete(scoreExclusions).where(eq(scoreExclusions.shipmentId, shipmentId));
      }
      return;
    }
    const values =
      request === "restart_score"
        ? { scoreFrom: new Date() }
        : { hidesAddress: request === "hide_address" };
    const marks = this.#marks.every(ticket.phone);
    // صف كُتب بالمفتاح السابق يتغير معه، وإلا بقي عنوانه مخفياً بعد أن أظهره
    await tx
      .update(customerPrivacy)
      .set(values)
      .where(inArray(customerPrivacy.phoneFingerprint, marks));
    await tx
      .insert(customerPrivacy)
      .values({
        phoneFingerprint: this.#marks.of(ticket.phone),
        maskedPhone: maskPhone(ticket.phone),
        ...values,
      })
      .onConflictDoNothing();
  }
}

/** طلب الزبون نفسه. التاجر لا يطلب إخفاء عنوان غيره */
async function customerTicket(tx: Tx, actor: Actor, id: number): Promise<TicketRow> {
  const [ticket] = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.id, id), eq(tickets.asker, "customer"), ticketsInScope(actor)));
  if (!ticket) throw notFound("التذكرة");
  return ticket;
}

/** فتحها بهاتفه هو، لا بهاتف قريبه */
async function isHisShipment(tx: Tx, { shipmentId, phone }: TicketRow): Promise<boolean> {
  if (shipmentId === null) return false;
  const [shipment] = await tx
    .select({ phone: shipments.recipientPhone })
    .from(shipments)
    .where(eq(shipments.id, shipmentId));
  return shipment?.phone === phone;
}

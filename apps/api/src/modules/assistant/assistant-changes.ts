/** بطاقة التغيير: كما تظهر، وما يحدث حين يؤكدها صاحبها */
import {
  type AssistantChange,
  type AssistantConfirmBody,
  CHANGE_STATUSES,
  CHANGE_TROUBLES,
  OPEN_CHANGES,
  ownChangeBody,
} from "@dahab/shared";
import { and, asc, eq, type SQL } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { areas, assistantChanges, shipmentChanges, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { currentValue } from "../changes/change-facts.ts";
import type { OwnChangesService } from "../changes/own-changes.service.ts";
import { addEvent, lockTicket, saveTicket } from "../tickets/ticket-file.ts";
import { answered, theirTurn } from "../tickets/ticket-moves.ts";

export type NewAssistantChange = Pick<
  AssistantChange,
  "number" | "kind" | "before" | "after" | "way" | "why"
>;
type Row = typeof assistantChanges.$inferSelect;

/** where يحصرها في رسالة أو تذكرة قرأها من يسأل، فشحنتها تُقرأ له */
export async function changesWhere(tx: Tx, where: SQL | undefined) {
  const rows = await elevated(tx, () =>
    tx
      .select({
        row: assistantChanges,
        number: shipments.number,
        recipientName: shipments.recipientName,
        areaName: areas.name,
        status: shipmentChanges.status,
        trouble: shipmentChanges.trouble,
      })
      .from(assistantChanges)
      .innerJoin(shipments, eq(shipments.id, assistantChanges.shipmentId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .leftJoin(shipmentChanges, eq(shipmentChanges.requestId, assistantChanges.id))
      .where(where)
      .orderBy(asc(assistantChanges.at)),
  );
  return rows.map(({ row, status, trouble, ...shipment }) => ({
    messageId: row.messageId,
    change: {
      ...shownOf(row),
      ...shipment,
      outcome: outcomeOf(status, trouble),
      isPending: status !== null && OPEN_CHANGES.some((open) => open === status),
    },
  }));
}
const shownOf = ({ id, kind, before, after, way, why, state }: Row) => ({
  ...{ id, kind, before, after, way, why, state },
});
const outcomeOf = (
  status: keyof typeof CHANGE_STATUSES | null,
  trouble: keyof typeof CHANGE_TROUBLES | null,
): string | null =>
  status &&
  [
    status === "waiting" ? "ينتظر تأكيد من بيده الشحنة" : CHANGE_STATUSES[status],
    trouble && CHANGE_TROUBLES[trouble].label,
  ]
    .filter(Boolean)
    .join(": ");

export class AssistantChangesService {
  readonly #db: Db;
  readonly #changes: Pick<OwnChangesService, "ask">;

  constructor(db: Db, changes: Pick<OwnChangesService, "ask">) {
    this.#db = db;
    this.#changes = changes;
  }

  /** ينفذه طريق التغيير المعتاد بقواعده كلها. رقم البطاقة رقم الطلب، فالضغطة الثانية لا تكرره */
  async confirm(
    member: Member,
    id: string,
    { code, toStaff }: AssistantConfirmBody,
    meta: RequestMeta,
  ): Promise<void> {
    const { row, number } = await this.#find(member, id);
    if (row.state === "dropped")
      throw new AppError(409, "dropped", "ألغيت هذا التغيير. اطلبه من جديد");
    if (row.state === "sent") return;
    const { kind, after: value } = row;
    const body = ownChangeBody.parse({
      ...{ requestId: id, reason: null, kind, value, toStaff },
      ...(code && { code }),
    });
    await this.#changes.ask(member, number, body, meta, { byAssistant: true });
    await this.#end(member, row, "sent");
  }

  async drop(member: Member, id: string): Promise<void> {
    const { row } = await this.#find(member, id);
    if (row.state === "proposed") await this.#end(member, row, "dropped");
  }

  #find(member: Member, id: string) {
    return this.#db.asMember(member, async (tx) => {
      const [row] = await tx.select().from(assistantChanges).where(eq(assistantChanges.id, id));
      if (!row) throw notFound("التغيير");
      const [shipment] = await elevated(tx, () =>
        tx.select().from(shipments).where(eq(shipments.id, row.shipmentId)),
      );
      if (!shipment) throw notFound("الشحنة");
      if (row.state === "proposed" && currentValue(row.kind, shipment) !== row.before) {
        const [sent] = await tx
          .select({ id: shipmentChanges.id })
          .from(shipmentChanges)
          .where(eq(shipmentChanges.requestId, id));
        // أُرسل فعلاً وانقطع قبل أن تُحفظ حال بطاقته
        if (!sent) {
          throw new AppError(409, "changed_since", "تغيرت الشحنة بعد هذه البطاقة. اطلبه من جديد");
        }
      }
      return { row, number: shipment.number };
    });
  }

  #end(member: Member, { id, ticketId }: Row, state: "sent" | "dropped"): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const [ended] = await tx
        .update(assistantChanges)
        .set({ state })
        .where(and(eq(assistantChanges.id, id), eq(assistantChanges.state, "proposed")))
        .returning();
      if (!ended || ticketId === null) return;
      const ticket = await lockTicket(tx, ticketId);
      if (ticket.status !== "waiting") return;
      const isSent = state === "sent";
      await saveTicket(tx, ticketId, { ...answered(ticket), ...theirTurn("solved") });
      const note = isSent
        ? "أكدت التغيير، وينتظر من بيده الشحنة"
        : "لم تؤكد التغيير، فبقيت الشحنة كما هي";
      await addEvent(tx, ticketId, "assistant", null, note);
    });
  }
}

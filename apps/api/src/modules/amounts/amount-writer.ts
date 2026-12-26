/** حفظ طلب المبلغ وتنفيذ الموافقة عليه. الطريق واحد، من أي جهة جاءت الموافقة */
import { randomUUID } from "node:crypto";
import {
  AMOUNT_ANSWER_MINUTES,
  AMOUNT_REASONS,
  type AmountWay,
  changeStopped,
  formatMoney,
  OWNER_JOINS_MINUTES,
} from "@dahab/shared";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { amountRequests } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { hasOpenCase } from "../changes/change-facts.ts";
import { saveChange } from "../changes/change-file.ts";
import type { ChangeWriter } from "../changes/change-writer.ts";
import { closeFollowUp, needFollowUp } from "../follow-ups/follow-up-file.ts";
import type { Author, ShipmentRow } from "../shipments/shipment-row.ts";
import { type AmountRow, endAmount, hasApprover, waitingAmountOf } from "./amount-file.ts";

type NewRequest = Pick<AmountRow, "requestId" | "after"> &
  Partial<Pick<AmountRow, "reason" | "note">>;
type Asker =
  { actor: Pick<Actor, "id" | "fullName"> } | { member: Pick<Member, "id" | "fullName"> };
interface Approval {
  way: AmountWay;
  /** من يُكتب التغيير باسمه في حركات الشحنة */
  author: Author;
  /** من وافق من فريق التاجر. null إذا وافقت قاعدته */
  member: { id: number; name: string } | null;
  confirmedBy?: string;
}

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

/** لماذا لا يتغير مبلغها الآن */
export const amountStopped = async (tx: Tx, row: ShipmentRow) =>
  changeStopped({
    status: row.status,
    direction: row.direction,
    returnDecided: row.returnDecidedAt !== null,
    hasOpenCase: await hasOpenCase(tx, row.id),
  });

/** هو عند الزبون الآن، ولا يكمل قبل الجواب */
export const isHolder = (row: ShipmentRow, { askedBy }: Pick<AmountRow, "askedBy">): boolean =>
  askedBy !== null && row.holderUserId === askedBy;

export class AmountWriter {
  readonly #changes: ChangeWriter;

  constructor(changes: ChangeWriter) {
    this.#changes = changes;
  }

  /** يحل محل ما كان ينتظر */
  async open(
    tx: Tx,
    author: Asker,
    row: ShipmentRow,
    { reason = null, note = null, ...request }: NewRequest,
  ): Promise<AmountRow> {
    const waiting = await waitingAmountOf(tx, row.id);
    if (waiting) await endAmount(tx, waiting.id, { status: "replaced" });
    const ownerOnly = !(await hasApprover(tx, row, row.codAmount - request.after));
    const isOurs = "actor" in author;
    const saved = await elevated(tx, () =>
      tx
        .insert(amountRequests)
        .values({
          ...{ ...request, reason, note, ownerOnly },
          ...(isOurs
            ? { askedBy: author.actor.id, askedByName: author.actor.fullName }
            : { askedByMember: author.member.id, askedByName: author.member.fullName }),
          shipmentId: row.id,
          before: row.codAmount,
          status: "waiting",
          ownerFrom: ownerOnly ? new Date() : inMinutes(OWNER_JOINS_MINUTES),
          dueAt: isOurs ? inMinutes(AMOUNT_ANSWER_MINUTES) : null,
        })
        .returning(),
    );
    return onlyRow(saved);
  }

  /** يعطي فريق التاجر وقته، ثم تتصل به المتابعة والمندوب ما زال ينتظر */
  async callMerchantLater(tx: Tx, row: ShipmentRow, request: AmountRow): Promise<void> {
    const { reason, note, after, before } = request;
    const what = `الزبون يدفع ${formatMoney(after)} بدل ${formatMoney(before)}`;
    const text = [what, reason && AMOUNT_REASONS[reason], note].filter(Boolean).join("، ");
    await needFollowUp(tx, row, "courier_waiting", text, {
      party: "merchant",
      nextAt: inMinutes(OWNER_JOINS_MINUTES),
    });
  }

  async approve(
    tx: Tx,
    row: ShipmentRow,
    request: AmountRow,
    { way, author, member, confirmedBy }: Approval,
  ): Promise<void> {
    // قد يبقى الطلب أياماً، وتُفتح قضية أو يتقرر الراجع قبل الرد
    const stopped = await amountStopped(tx, row);
    if (stopped) {
      const text = "member" in author ? stopped.merchant : stopped.staff;
      throw new AppError(409, "change_not_allowed", text);
    }
    const value = String(request.after);
    const field = { kind: "amount", value } as const;
    const after = await this.#changes.write(tx, author, row, {
      ...field,
      note: noteOf(way, member),
    });
    const change = await this.#changes.record(
      tx,
      author,
      row,
      {
        ...{ ...field, asker: "merchant", reason: null },
        ...{ requestId: randomUUID(), before: String(row.codAmount) },
      },
      after,
    );
    const now = new Date();
    if (isHolder(row, request)) {
      // هو من طلبه وينتظره، فلا يُسأل عنه ثانية
      await saveChange(tx, change.id, {
        ...{ status: "seen", dueAt: null, answeredAt: now },
        ...{ answeredBy: request.askedBy, answeredByName: request.askedByName },
      });
    }
    await endAmount(tx, request.id, {
      ...{ status: "approved", way, answeredAt: now, confirmedBy },
      ...(member && { answeredByMember: member.id, answeredByName: member.name }),
    });
    await stopCalling(tx, row);
  }

  async refuse(
    tx: Tx,
    row: ShipmentRow,
    { id }: AmountRow,
    member: { id: number; name: string },
  ): Promise<void> {
    await endAmount(tx, id, {
      status: "refused",
      answeredAt: new Date(),
      ...{ answeredByMember: member.id, answeredByName: member.name },
    });
    await stopCalling(tx, row);
  }
}

const stopCalling = (tx: Tx, { id }: ShipmentRow) =>
  closeFollowUp(tx, id, "answered", null, ["courier_waiting"]);

function noteOf(way: AmountWay, member: Approval["member"]): string {
  switch (way) {
    case "app":
      return `وافق ${member?.name} من تطبيق التاجر`;
    case "code":
      return `وافق ${member?.name} برمز وصل هاتفه`;
    case "rule":
      return "بموافقة سابقة من التاجر";
  }
}

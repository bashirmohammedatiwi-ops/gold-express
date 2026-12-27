/** من المحادثة إلى موظف: تذكرة فيها الملخص وكلام التاجر كما كتبه */
import { randomUUID } from "node:crypto";
import { MONEY_TOPICS, memberCan, type TicketTopic } from "@dahab/shared";
import { type Db, elevated } from "../../db/client.ts";
import { signerOf } from "../../lib/actor.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { openTheirs, sameOpen, visibleShipment } from "../merchant-help/own-problem.ts";
import { assertNotFlooding } from "../merchant-help/own-tickets.service.ts";
import { takeOwnerStep } from "../tickets/owner-steps.ts";
import { noticeRepeated } from "../tickets/repeated.ts";
import { lockTicket } from "../tickets/ticket-file.ts";

interface Request {
  topic: TicketTopic;
  number: string | null;
  /** null إذا لم يلخصه أحد */
  summary: string | null;
  words: string;
}

export class EmployeeDesk {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /**
   * طلب مفتوح عن الشيء نفسه يُكتب فيه الكلام الجديد، ولا يُفتح غيره.
   * رقم لا يراه كاتبه لا يوقف طلبه: يصل الموظف مكتوباً بلا شحنة.
   */
  tell(member: Member, { topic, number, summary, words }: Request): Promise<number> {
    const needsMoney = (MONEY_TOPICS as readonly TicketTopic[]).includes(topic);
    if (needsMoney && !memberCan(member, "money.use")) {
      throw forbidden("ليست لديه صلاحية المال. يسأل عنه صاحب الحساب");
    }
    return this.#db.asMember(member, async (tx) => {
      const shipment = (number && (await visibleShipment(tx, member, number))) || null;
      const text = [
        summary,
        summary ? `كما كتبها: ${words}` : words,
        number && !shipment && `ذكر الرقم ${number}، ولم نجده في شحناته`,
      ]
        .filter(Boolean)
        .join("\n\n");
      const report = { shipment, payoutId: null, text };
      const same = await sameOpen(tx, member, topic, report);
      if (same) {
        const row = await lockTicket(tx, same);
        await takeOwnerStep(tx, signerOf(member), row, { step: "answer", note: words });
        return same;
      }
      await assertNotFlooding(tx, member);
      const about = { ...report, requestId: randomUUID(), topic, chosen: null };
      const opened = await elevated(tx, () => openTheirs(tx, member, about));
      if (!opened) throw new AppError(409, "request_reused", "وصلنا هذا الطلب");
      await noticeRepeated(tx, opened);
      return opened.id;
    });
  }
}

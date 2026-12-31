/**
 * نقل النقد خطوة خطوة: أمر، ثم عدّ المرسل، ثم ختم وشاهدان، ثم الطريق، ثم عدّ المستلم.
 * ما يخرج يبقى باسم المرسل حتى يُعدّ عند المستلم، وكل فرق تُفتح له قضية ولا يوقف النقد.
 */
import type {
  NoteCounts,
  TransferAction,
  TransferDetail,
  transferCreateBody,
  transferListQuery,
  transferParcelBody,
} from "@dahab/shared";
import { and, asc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cashTransfers, cashTransferWitnesses, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { worksInBranch } from "../../lib/covers.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE } from "../../lib/page.ts";
import { inBranches, openBranchName } from "../../lib/scope.ts";
import { branchName } from "../organization/branches.service.ts";
import { arrive, countToSend, sendOff } from "./transfer-moves.ts";
import { mayApprove, type Progress, type TransferRow, transferActions } from "./transfer-rules.ts";
import * as store from "./transfer-store.ts";
import {
  beforeCursor,
  countsOf,
  listTransfers,
  OPEN_TRANSFERS,
  peopleFor,
  viewTransfer,
  witnessesOf,
} from "./transfer-view.ts";

const NOT_NOW: Record<TransferAction, string> = {
  count: "يعدّه موظف آخر في المكان الذي يخرج منه",
  pack: "عُدّ النقد أولاً، ثم اكتب رقم الختم",
  witness: "لست من الشاهدين، أو سُجل تأكيدك",
  send: "لا يخرج قبل أن يؤكد الشاهدان من حسابيهما",
  receive: "يستلمه موظف النقد في المكان الذي وصله، غير من أمر به أو أرسله أو حمله أو شهد عليه",
  accept: "يشهد على الفرق موظف آخر بعد عدّ المستلم",
  cancel: "خرج النقد، فلا يُلغى",
};

export class TransfersService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof transferListQuery>, size = PAGE) {
    const isOpen = inArray(cashTransfers.status, [...OPEN_TRANSFERS]);
    const isEnded = notInArray(cashTransfers.status, [...OPEN_TRANSFERS]);
    const where = and(
      query.branchId ? eq(cashTransfers.branchId, query.branchId) : undefined,
      query.kind ? eq(cashTransfers.kind, query.kind) : undefined,
      query.open === undefined ? undefined : query.open ? isOpen : isEnded,
      beforeCursor(query.cursor),
    );
    return this.#db.asActor(actor, (tx) => listTransfers(tx, actor, where, size));
  }

  get(actor: Actor, id: number): Promise<TransferDetail> {
    return this.#db.asActor(actor, (tx) => viewTransfer(tx, actor, id));
  }

  /** المدير يعتمد التوريد، أو الإدارة تأمر بتمويل فرع */
  create(actor: Actor, input: z.output<typeof transferCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      if (!mayApprove(actor, input)) throw forbidden("تمويل الفروع تأمر به الإدارة العامة");
      await branchName(tx, input.branchId);
      if ((await openBranchName(tx, input.branchId)) === null) {
        throw invalidField("branchId", "الفرع مغلق");
      }
      if (input.kind === "fund") {
        const before = await store.fundJustOrdered(tx, actor, input);
        if (before !== null) return viewTransfer(tx, actor, before);
      }
      const row = await store.insert(tx, {
        kind: input.kind,
        branchId: input.branchId,
        status: "approved",
        approvedBy: actor.id,
        approvedByName: actor.fullName,
        required: input.kind === "fund" ? input.amount : null,
      });
      if (!row) throw new AppError(409, "remit_open", "للفرع توريد لم يخرج بعد");
      await store.log(tx, actor, meta, "cash.transfer_approved", row, { amount: row.required });
      return viewTransfer(tx, actor, row.id);
    });
  }

  receivers(actor: Actor): Promise<{ id: string; name: string }[]> {
    return this.#db.asActor(actor, (tx) => cashColleagues(tx, actor));
  }

  /** زميل يستلم الصندوق كله. لا ختم ولا طريق، لكن كل منهما يعدّ */
  handOver(actor: Actor, receiverId: string, notes: NoteCounts): Promise<TransferDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId } = actor;
      if (branchId === null) throw forbidden("تسليم الصندوق بين موظفي الفرع");
      const receiver = (await cashColleagues(tx, actor)).find(({ id }) => id === receiverId);
      if (!receiver) {
        throw invalidField("receiverId", "اختر زميلاً يعمل بالنقد في فرعك");
      }
      const row = await store.insert(tx, {
        kind: "handover",
        branchId,
        status: "approved",
        receiverId: receiver.id,
        receiverName: receiver.name,
      });
      if (!row) throw new Error("a handover has no limit to break");
      await countToSend(tx, actor, row, notes);
      return viewTransfer(tx, actor, row.id);
    });
  }

  count(actor: Actor, id: number, notes: NoteCounts): Promise<TransferDetail> {
    return this.#step(actor, id, "count", (tx, row) => countToSend(tx, actor, row, notes));
  }

  /** الختم والحامل والشاهدان. تغيير أي منها يعيد التأكيد من جديد */
  pack(actor: Actor, id: number, input: z.output<typeof transferParcelBody>) {
    return this.#step(actor, id, "pack", async (tx, row, progress) => {
      const { carriers, candidates } = await peopleFor(tx, row);
      const carrier = carriers.find((person) => person.id === input.carrierId);
      if (!carrier) throw invalidField("carrierId", "اختر مندوباً أو سائقاً في الفرع");
      const witnesses = candidates.filter((person) => input.witnessIds.includes(person.id));
      if (witnesses.length !== input.witnessIds.length) {
        throw invalidField("witnessIds", "الشاهد موظف في المكان، غير من عدّ ومن يحمل");
      }
      // قد تصل إعادة الطلب بعد تأكيد أحد الشاهدين. ترتيب الشاهدين لا يغيّر الطرد.
      if (
        row.seal === input.seal &&
        row.carrierId === carrier.id &&
        progress.witnesses.length === witnesses.length &&
        progress.witnesses.every(({ id }) => input.witnessIds.includes(id))
      ) {
        return;
      }
      await store.dropWitnesses(tx, id);
      await elevated(tx, () =>
        tx.insert(cashTransferWitnesses).values(
          witnesses.map((person) => ({
            transferId: id,
            userId: person.id,
            userName: person.name,
          })),
        ),
      );
      await store.save(tx, id, {
        seal: input.seal,
        carrierId: carrier.id,
        carrierName: carrier.name,
      });
    });
  }

  witness(actor: Actor, id: number): Promise<TransferDetail> {
    return this.#step(actor, id, "witness", (tx) =>
      elevated(tx, () =>
        tx
          .update(cashTransferWitnesses)
          .set({ confirmedAt: new Date() })
          .where(
            and(
              eq(cashTransferWitnesses.transferId, id),
              eq(cashTransferWitnesses.userId, actor.id),
            ),
          ),
      ),
    );
  }

  send(actor: Actor, id: number, meta: RequestMeta): Promise<TransferDetail> {
    return this.#step(actor, id, "send", (tx, row) => sendOff(tx, actor, row, meta));
  }

  /** إذا طابق المعدود ما أُرسل انتهى النقل. وإلا يعيد العدّ أو يشهد غيره على الفرق */
  receive(actor: Actor, id: number, notes: NoteCounts, meta: RequestMeta) {
    return this.#step(actor, id, "receive", async (tx, row) => {
      const total = await store.addCount(tx, actor, id, "receive", notes);
      await store.save(tx, id, { receiverId: actor.id, receiverName: actor.fullName });
      if (total === row.sent) await arrive(tx, actor, row, actor.id, total, meta);
    });
  }

  accept(actor: Actor, id: number, note: string | null, meta: RequestMeta) {
    return this.#step(actor, id, "accept", async (tx, row) => {
      const counted = (await countsOf(tx, id, "receive")).at(-1)?.total ?? 0;
      if (row.receiverId === null) throw new Error(`transfer ${id} was counted by no one`);
      await store.save(tx, id, { acceptedBy: actor.id, acceptedByName: actor.fullName, note });
      await arrive(tx, actor, row, row.receiverId, counted, meta);
    });
  }

  cancel(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<TransferDetail> {
    return this.#step(actor, id, "cancel", async (tx, row) => {
      await store.save(tx, id, { status: "cancelled", note });
      await store.log(tx, actor, meta, "cash.transfer_cancelled", row, { note });
    });
  }

  /** قفل النقل، ثم فحص الحق في الخطوة، ثم تنفيذها */
  #step(
    actor: Actor,
    id: number,
    action: TransferAction,
    run: (tx: Tx, row: TransferRow, progress: Progress) => Promise<unknown>,
  ): Promise<TransferDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(eq(cashTransfers.id, id), inBranches(actor, cashTransfers.branchId));
      const [seen] = await tx.select({ id: cashTransfers.id }).from(cashTransfers).where(here);
      if (!seen) throw notFound("نقل النقد");
      const row = await elevated(tx, async () =>
        onlyRow(
          await tx.select().from(cashTransfers).where(eq(cashTransfers.id, id)).for("update"),
        ),
      );
      const progress = {
        receiveCounts: (await countsOf(tx, id, "receive")).length,
        witnesses: await witnessesOf(tx, [id]),
      };
      if (!transferActions(actor, row, progress).includes(action)) {
        throw forbidden(NOT_NOW[action]);
      }
      await run(tx, row, progress);
      return viewTransfer(tx, actor, id);
    });
  }
}

/** من يستلم الصندوق منه: موظف نقد آخر في فرعه */
const cashColleagues = (tx: Tx, { id, branchId }: Actor): Promise<{ id: string; name: string }[]> =>
  tx
    .select({ id: users.id, name: users.fullName })
    .from(users)
    .where(
      and(
        branchId === null ? sql`false` : worksInBranch(branchId, "cash.receive"),
        ne(users.id, id),
        users.isActive,
      ),
    )
    .orderBy(asc(users.fullName));

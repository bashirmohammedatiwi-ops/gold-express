/** ما يُصحح أو يُضاف بعد النقل: يعدّه المحاسب، ويوافق عليه غيره */
import {
  type OpeningMove,
  type OpeningMoveBody,
  type OpeningMoveList,
  type openingMovesQuery,
  usesOldSystem,
} from "@dahab/shared";
import { and, desc, eq, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  branches,
  merchants,
  openingMoves,
  openingPapers,
  openings,
  photos,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches, merchantsInScope } from "../../lib/scope.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { mayRefuse, maySign, sideOf, waitsForMerchant } from "./move-rules.ts";
import { agreeToMove, approveMove, logMove, turnDown } from "./move-steps.ts";
import { assertNumberIsFree } from "./old-parcel.ts";
import {
  assertNewPhoto,
  assertNotUploader,
  PAPER,
  paperOf,
  receivePaper,
  type SentPaper,
  savePaper,
} from "./signed-papers.ts";
import type { MoveRow } from "./statement-store.ts";

type Body<K extends OpeningMoveBody["kind"]> = Extract<OpeningMoveBody, { kind: K }>;
type NewMove = Omit<
  typeof openingMoves.$inferInsert,
  "kind" | "requestId" | "preparedBy" | "preparedByName"
>;

export class OpeningMoves {
  readonly #db: Db;
  readonly #photos: FileStore;

  constructor(db: Db, photos: FileStore) {
    this.#db = db;
    this.#photos = photos;
  }

  list(
    actor: Actor,
    { branchId, status, cursor }: z.output<typeof openingMovesQuery>,
    size = PAGE,
  ): Promise<OpeningMoveList> {
    const where = and(
      inBranches(actor, openingMoves.branchId),
      branchId === undefined ? undefined : eq(openingMoves.branchId, branchId),
      status && eq(openingMoves.status, status),
      cursor === undefined ? undefined : lt(openingMoves.id, cursor),
    );
    return this.#db.asActor(actor, async (tx) =>
      pageOf(await read(tx, actor, where, size + 1), ({ id }) => id, size),
    );
  }

  prepare(actor: Actor, body: OpeningMoveBody, meta: RequestMeta): Promise<OpeningMove> {
    return this.#db.asActor(actor, async (tx) => {
      const [sent] = await read(tx, actor, eq(openingMoves.requestId, body.requestId), 1);
      if (sent) return sent;
      const values = await newMove(tx, actor, body);
      const move = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(openingMoves)
            .values({
              ...{ ...values, kind: body.kind, requestId: body.requestId },
              ...{ preparedBy: actor.id, preparedByName: actor.fullName },
            })
            .returning(),
        ),
      );
      const by = { actor, signer: actor, name: actor.fullName };
      await logMove(tx, meta, by, move, { action: "opening.move_prepared" });
      return find(tx, actor, move.id);
    });
  }

  approve(actor: Actor, id: number, meta: RequestMeta): Promise<OpeningMove> {
    return this.#change(actor, id, async (tx, move, openedAt) => {
      const side = sideOf(actor, move, openedAt);
      if (!side) throw forbidden("الموافقة الآن ليست لك");
      await approveMove(tx, move, { side, actor }, meta);
    });
  }

  refuse(actor: Actor, id: number, reason: string, meta: RequestMeta): Promise<OpeningMove> {
    return this.#change(actor, id, async (tx, move, openedAt) => {
      if (!mayRefuse(actor, move, openedAt)) throw forbidden("الرفض الآن ليس لك");
      await turnDown(tx, move, { actor, signer: actor, name: actor.fullName }, reason, meta);
    });
  }

  /** وافق التاجر بتوقيعه على ورقة بدل تطبيقه */
  sign(actor: Actor, id: number, sent: SentPaper, meta: RequestMeta): Promise<OpeningMove> {
    return receivePaper(this.#photos, sent, {
      check: async (hash) => {
        await this.#change(actor, id, async (tx, move) => {
          await signedAbout(tx, actor, move);
          await assertNewPhoto(tx, hash);
        });
      },
      record: (kept) =>
        this.#change(actor, id, async (tx, move) => {
          const about = await signedAbout(tx, actor, move);
          const paperId = await savePaper(tx, actor, kept, about);
          const by = { actor, signer: actor, name: `توقيعه على الورقة ${kept.number}` };
          await agreeToMove(tx, move, by, meta, paperId);
        }),
    });
  }

  #change(
    actor: Actor,
    id: number,
    run: (tx: Tx, move: MoveRow, openedAt: Date | null) => Promise<void>,
  ): Promise<OpeningMove> {
    return this.#db.asActor(actor, async (tx) => {
      const { merchantId } = await find(tx, actor, id);
      await elevated(tx, async () => {
        // مال التاجر قبل الطلب، كما يقفلهما التاجر من تطبيقه
        if (merchantId !== null) await lockMerchantMoney(tx, merchantId);
        const move = onlyRow(
          await tx.select().from(openingMoves).where(eq(openingMoves.id, id)).for("update"),
        );
        if (move.status !== "waiting")
          throw new AppError(409, "move_ended", "انتهى هذا الطلب من قبل");
        await run(tx, move, await openedAtOf(tx, move));
      });
      return find(tx, actor, id);
    });
  }
}

async function openedAtOf(tx: Tx, { openingId }: MoveRow): Promise<Date | null> {
  if (openingId === null) return null;
  const [row] = await tx
    .select({ at: openings.approvedAt })
    .from(openings)
    .where(eq(openings.id, openingId));
  return row?.at ?? null;
}

const newMove = (tx: Tx, actor: Actor, body: OpeningMoveBody): Promise<NewMove> => {
  switch (body.kind) {
    case "correction":
      return newCorrection(tx, actor, body);
    case "shipment":
      return newParcel(tx, actor, body);
    case "office":
      return newOfficeCash(tx, actor, body);
  }
};

/** ما يُكتب على ورقته، بعد التأكد أن من يسجّلها لم يكتب المبلغ */
async function signedAbout(tx: Tx, actor: Actor, move: MoveRow) {
  const { openingId, branchId, merchantId } = move;
  if (!waitsForMerchant(move)) throw new AppError(409, "answered", "لا ينتظر جواب التاجر");
  if (openingId === null || branchId === null || merchantId === null) {
    throw new Error(`move ${move.id} is about no merchant`);
  }
  if (move.preparedBy === actor.id) throw forbidden("حضّرت هذا الطلب، فيسجّل ورقته غيرك");
  await assertNotUploader(tx, actor, openingId);
  return { openingId, branchId, merchantId };
}

async function newCorrection(
  tx: Tx,
  actor: Actor,
  { merchantId, amount, reason }: Body<"correction">,
): Promise<NewMove> {
  if (amount === 0) throw invalidField("amount", "اكتب المبلغ");
  const merchant = await merchantFor(tx, actor, merchantId);
  const { id: openingId, branchId } = await openingOf(tx, merchant.branchId);
  return {
    ...{ openingId, branchId, merchantId, amount, reason },
    needsMerchant: amount < 0,
  };
}

async function newParcel(
  tx: Tx,
  actor: Actor,
  { merchantId, branchId, shipment }: Body<"shipment">,
): Promise<NewMove> {
  await merchantFor(tx, actor, merchantId);
  if (actor.scope === "branch" && actor.branchId !== branchId) throw forbidden("القطعة في فرع آخر");
  const { id: openingId } = await openingOf(tx, branchId);
  if (shipment.fee > shipment.cash && shipment.wasPaid === "yes") {
    throw invalidField("fee", "أجرتها أكبر من مبلغها، فلا يُدفع عنها للتاجر");
  }
  const { oldNumber } = shipment;
  await elevated(tx, async () => {
    await assertNumberIsFree(tx, oldNumber);
    const [waiting] = await tx
      .select({ id: openingMoves.id })
      .from(openingMoves)
      .where(and(eq(openingMoves.oldNumber, oldNumber), eq(openingMoves.status, "waiting")));
    if (waiting) throw invalidField("oldNumber", "طلب إضافتها ينتظر الموافقة");
  });
  return {
    ...{ openingId, branchId, merchantId, oldNumber, details: { shipment } },
    ...{ amount: shipment.wasPaid === "yes" ? shipment.fee - shipment.cash : 0 },
    ...{ reason: shipment.evidence, needsMerchant: true },
  };
}

async function newOfficeCash(
  tx: Tx,
  actor: Actor,
  { amount, account, userId, fromBranchId, reason, paper }: Body<"office">,
): Promise<NewMove> {
  if (actor.scope !== "company") throw forbidden("تكتبها محاسبة الإدارة العامة");
  if (amount === 0) throw invalidField("amount", "اكتب المبلغ");
  const holder = account === "cash_box" ? await officeHolder(tx, userId) : null;
  if (fromBranchId !== null) {
    const [branch] = await tx.select().from(branches).where(eq(branches.id, fromBranchId));
    if (!branch || !usesOldSystem(branch.stage)) {
      throw invalidField("fromBranchId", "انتقل هذا الفرع، فنقده يصل برحلة نقد عادية");
    }
  }
  return {
    ...{ amount, reason, paper, fromBranchId },
    details: { account, userId: holder?.id ?? null, userName: holder?.fullName ?? null },
  };
}

async function officeHolder(tx: Tx, userId: string | null) {
  if (userId === null) throw invalidField("userId", "اختر صاحب الصندوق");
  const [holder] = await tx.select().from(users).where(eq(users.id, userId));
  if (holder?.scope !== "company" || !holder.isActive) {
    throw invalidField("userId", "ليس من موظفي الإدارة العامة");
  }
  return holder;
}

async function merchantFor(tx: Tx, actor: Actor, id: number) {
  const [merchant] = await tx
    .select()
    .from(merchants)
    .where(and(eq(merchants.id, id), merchantsInScope(actor)));
  if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
  return merchant;
}

async function openingOf(tx: Tx, branchId: number) {
  const [opening] = await elevated(tx, () =>
    tx
      .select()
      .from(openings)
      .where(and(eq(openings.branchId, branchId), eq(openings.status, "approved"))),
  );
  if (!opening) throw new AppError(409, "not_opened", "لم ينتقل هذا الفرع من النظام القديم بعد");
  return opening;
}

function placeOrParcel({ details }: MoveRow): Pick<OpeningMove, "shipment" | "cashPlace"> {
  if (!details) return { shipment: null, cashPlace: null };
  if ("shipment" in details) {
    const { cash, fee, wasPaid } = details.shipment;
    return { shipment: { cash, fee, wasPaid }, cashPlace: null };
  }
  return { shipment: null, cashPlace: details.userName ? `صندوق ${details.userName}` : "البنك" };
}

async function find(tx: Tx, actor: Actor, id: number) {
  const where = and(eq(openingMoves.id, id), inBranches(actor, openingMoves.branchId));
  const [move] = await read(tx, actor, where, 1);
  if (!move) throw notFound("الطلب");
  return move;
}

const from = alias(branches, "from_branch");
async function read(
  tx: Tx,
  actor: Actor,
  where: ReturnType<typeof and>,
  limit: number,
): Promise<OpeningMove[]> {
  // مدير الفرع يوافق على تاجر قد لا يخص فرعه: متجره عنده وحسابه في غيره
  const rows = await elevated(tx, () =>
    tx
      .select({
        move: openingMoves,
        branchName: branches.name,
        fromName: from.name,
        merchantName: merchants.name,
        openedAt: openings.approvedAt,
        signed: PAPER,
      })
      .from(openingMoves)
      .leftJoin(openingPapers, eq(openingPapers.id, openingMoves.paperId))
      .leftJoin(photos, eq(photos.id, openingPapers.photoId))
      .leftJoin(branches, eq(branches.id, openingMoves.branchId))
      .leftJoin(from, eq(from.id, openingMoves.fromBranchId))
      .leftJoin(merchants, eq(merchants.id, openingMoves.merchantId))
      .leftJoin(openings, eq(openings.id, openingMoves.openingId))
      .where(where)
      .orderBy(desc(openingMoves.id))
      .limit(limit),
  );
  return rows.map(({ move, branchName, fromName, merchantName, openedAt, signed }) => ({
    ...{ id: move.id, kind: move.kind, status: move.status, at: move.at.toISOString() },
    ...{ branchName: branchName ?? fromName, merchantId: move.merchantId, merchantName },
    ...{ amount: move.amount || null, oldNumber: move.oldNumber, reason: move.reason },
    ...placeOrParcel(move),
    ...{ paper: move.paper ?? paperOf(signed).number, preparedByName: move.preparedByName },
    paperPhoto: paperOf(signed).photo,
    ...{ branchByName: move.branchByName, officeByName: move.officeByName },
    ...{ merchantByName: move.merchantByName },
    needsMerchant: waitsForMerchant(move),
    maySign: maySign(actor, move),
    ...{ refusedByName: move.refusedByName, refuseReason: move.refuseReason },
    mayApprove: sideOf(actor, move, openedAt) !== null,
    mayRefuse: mayRefuse(actor, move, openedAt),
  }));
}

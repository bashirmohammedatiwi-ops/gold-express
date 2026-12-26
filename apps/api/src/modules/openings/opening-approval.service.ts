/**
 * موافقة الإدارة: تدخل الدفعة كلها في معاملة واحدة ويُفتح الفرع، أو لا يدخل منها شيء.
 * يعيد كل فحص هنا، لأن ما صح عند التوقيع قد يتغير قبلها.
 */
import {
  type BranchStage,
  OPENING_CHECKS,
  type Opening,
  type OpeningCheckCode,
  usesOldSystem,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import { balance } from "../../lib/ledger.ts";
import { changeOpening } from "./opening-change.ts";
import { checkOpening } from "./opening-check.ts";
import { enterMoney } from "./opening-ledger.ts";
import { type OpeningRecord, readableRows } from "./opening-rows.ts";
import { enterShipments } from "./opening-shipments.ts";
import { balanceOf, checksOf, type OpeningState, readState } from "./opening-state.ts";
import { matchersOf, oneAtATime, saveOpening } from "./opening-store.ts";

export class OpeningApproval {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  approve(actor: Actor, id: number, meta: RequestMeta): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta, before: oneAtATime }, async (tx, opening) => {
      const state = await readState(tx, opening);
      await assertFourth(tx, actor, state);
      assertReady(state);
      const checked = await checkOpening(tx, opening, await readableRows(tx, id));
      if (
        Object.values(checked.rows).some((rows) => rows.some(({ problem }) => problem !== null))
      ) {
        throw notReady("تغيّر شيء بعد التوقيع فصار في الملفات سطر مرفوض. افتحها وراجعها");
      }
      const at = new Date();
      const stageBefore = await oldStageOf(tx, opening.branchId);
      const about = { opening, actor, at, stageBefore };
      const before = await balance(tx, "opening_balance", { branchId: opening.branchId });
      const entered = await enterMoney(tx, about, { dues: checked.dues, state });
      const pieces = await enterShipments(tx, about, checked);
      await assertAllEntered(tx, opening, { state, entered, before, pieces: pieces.entered });
      await tx.update(branches).set({ stage: "working" }).where(eq(branches.id, opening.branchId));
      await saveOpening(tx, id, {
        ...{ status: "approved", balance: entered, approvedAt: at, stageBefore },
        ...{ approvedBy: actor.id, approvedByName: actor.fullName },
      });
      return { action: "opening.approved", after: { ...pieces, balance: entered } };
    });
  }
}

const notReady = (message: string) => new AppError(409, "opening_not_ready", message);

/** من يرفع ومن يوقّع ومن يطابق ومن يوافق أربعة. ومن عدّ صندوقاً أو شهد عليه لا يوافق */
async function assertFourth(tx: Tx, actor: Actor, state: OpeningState): Promise<void> {
  const { opening, files, counts } = state;
  if (actor.scope !== "company") throw forbidden("الموافقة للإدارة العامة");
  const others = [
    ...files.map(({ uploadedBy }) => uploadedBy),
    ...counts.flatMap(({ userId, witnessId }) => [userId, witnessId]),
    opening.signedBy,
    ...(await matchersOf(tx, opening)),
  ];
  if (others.includes(actor.id)) {
    throw forbidden("شاركت في تحضير هذه الدفعة، فيوافق عليها غيرك");
  }
}

function assertReady(state: OpeningState): void {
  const checks = checksOf(state);
  const codes = Object.keys(OPENING_CHECKS) as OpeningCheckCode[];
  const left = codes.find((code) => !checks[code].isOk);
  if (left) throw notReady(`${OPENING_CHECKS[left].todo}: ${checks[left].detail}`);
}

interface Entered {
  state: OpeningState;
  entered: number;
  before: number;
  pieces: number;
}
/** ما كُتب في الدفتر أمام ما في الملفات. الاختلاف خطأ عندنا، فلا يدخل شيء */
async function assertAllEntered(
  tx: Tx,
  { id, branchId }: OpeningRecord,
  { state, entered, before, pieces }: Entered,
): Promise<void> {
  const now = await balance(tx, "opening_balance", { branchId });
  const wanted = balanceOf(state);
  if (entered !== wanted || now - before !== wanted || pieces !== state.scans.inFile) {
    throw new Error(`opening ${id}: entered ${entered} of ${wanted}, and ${pieces} shipments`);
  }
}

/** حاله قبل النقل. حفظ الفرع لا يغيّرها ما دامت له دفعة، فغير ذلك خطأ عندنا */
async function oldStageOf(tx: Tx, branchId: number): Promise<BranchStage> {
  const { stage } = onlyRow(await tx.select().from(branches).where(eq(branches.id, branchId)));
  if (!usesOldSystem(stage)) throw new Error(`branch ${branchId} is ${stage}, so nothing moves`);
  return stage;
}

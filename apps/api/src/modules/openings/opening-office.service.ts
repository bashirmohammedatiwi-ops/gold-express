/** ما تفعله الإدارة قبل الموافقة: أرقامها من سجلاتها، وأسباب الفروق، واتصالها بالتجار، وقرار الغائب */
import type { Opening, openingCallBody, openingFiguresBody, openingGapBody } from "@dahab/shared";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { openingCalls } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { changeOpening } from "./opening-change.ts";
import { assertOffice } from "./opening-counts.service.ts";
import { isTooMany, readState } from "./opening-state.ts";
import { saveOpening } from "./opening-store.ts";
import { isBlind } from "./opening-view.ts";

export class OpeningOffice {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** مرة واحدة: بعدها تظهر أرقام الفرع، فلا تُعدّل لتطابقها. الخطأ فيها فرق يُكتب سببه */
  figures(
    actor: Actor,
    id: number,
    { merchants, held, hasOwnRecords }: z.output<typeof openingFiguresBody>,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      if (row.figuresBy !== null) {
        throw new AppError(409, "figures_entered", "دخلت أرقام الإدارة. اكتب سبب الفرق ووثيقته");
      }
      await saveOpening(tx, id, {
        ...{ officeMerchants: merchants, officeHeld: held, hasOwnRecords },
        ...{ figuresBy: actor.id, figuresByName: actor.fullName },
      });
      return { action: "opening.figures", after: { merchants, held, hasOwnRecords } };
    });
  }

  explainGap(
    actor: Actor,
    id: number,
    { code, reason, document }: z.output<typeof openingGapBody>,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      const gap = (await readState(tx, row)).gaps.find((one) => one.code === code);
      if (!gap) throw notFound("الفرق");
      await saveOpening(tx, id, {
        gapReasons: { ...row.gapReasons, [code]: { reason, document, byName: actor.fullName } },
      });
      return { action: "opening.gap_explained", after: { ...gap, reason, document } };
    });
  }

  call(
    actor: Actor,
    { id, merchantId }: { id: number; merchantId: number },
    { result, note }: z.output<typeof openingCallBody>,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      if (isBlind(actor, row)) {
        throw new AppError(409, "figures_first", "أدخل أرقام الإدارة أولاً، ثم اتصل بالتجار");
      }
      const wanted = (await readState(tx, row)).calls.find((one) => one.merchantId === merchantId);
      if (!wanted) throw notFound("الاتصال");
      const values = {
        ...{
          result,
          note,
          amount: wanted.amount,
          calledBy: actor.id,
          calledByName: actor.fullName,
        },
        calledAt: new Date(),
      };
      await tx
        .insert(openingCalls)
        .values({ openingId: id, merchantId, ...values })
        .onConflictDoUpdate({
          target: [openingCalls.openingId, openingCalls.merchantId],
          set: values,
        });
      return {
        action: "opening.called",
        after: { merchant: wanted.name, amount: wanted.amount, result },
      };
    });
  }

  /** الغائب كثير: يكمل النقل بقرار مكتوب ممن يوافق عليه، أو يتأجل */
  acceptMissing(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      if (actor.scope !== "company") throw forbidden("القرار للإدارة العامة");
      const state = await readState(tx, row);
      if (!isTooMany(state)) throw new AppError(409, "not_many", "الغائب قليل ولا يحتاج قراراً");
      await saveOpening(tx, id, { missingDecision: note, missingDecidedBy: actor.id });
      return { action: "opening.missing_accepted", after: { ...state.scans, note } };
    });
  }
}

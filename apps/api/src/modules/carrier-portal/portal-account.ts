/** حساب الشركة ومطابقته من بوابتها. قراءة وجواب: لا مال يتحرك من هنا، والتسوية وحدها تحركه */
import {
  type CarrierLine,
  type carrierLinesQuery,
  type PortalAccount,
  type PortalHome,
  type PortalSettlement,
  type portalAnswerBody,
  RECONCILE_STEPS,
  type ReconcileReceived,
  type ReconcileRow,
  type ReconciliationFile,
  type reconcileFileQuery,
  type reconcileRowsQuery,
} from "@dahab/shared";
import { and, asc, desc, eq, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  carrierLines,
  carrierPrices,
  carrierReconciliationRows,
  carrierSettlements,
  carrierPortalParcels as seen,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { CarrierUser } from "../../lib/carrier-user.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { qualified } from "../../lib/scope.ts";
import { LINES_IN, lineView } from "../carriers/carrier-account.service.ts";
import { carrierOf, saveCarrier } from "../carriers/carrier-file.ts";
import { moneyOf } from "../carriers/carrier-money.ts";
import { settlementView } from "../carriers/carrier-settlement.ts";
import { ourStatement } from "../carriers/reconciliation/our-side.ts";
import type { Period } from "../carriers/reconciliation/period.ts";
import { start } from "../carriers/reconciliation/reconciliation.service.ts";
import {
  fileOf,
  listOf,
  onlyRowOf,
  questionsOf,
  rowsOf,
  rowView,
} from "../carriers/reconciliation/reconciliation-view.ts";
import { readTheirFile } from "../carriers/reconciliation/their-file.ts";
import { countsOf } from "./portal-parcels.ts";

/** لكل سطر في الصفحة وحده. ربطها بالجدول كان يقرأ شحنات الشركة كلها مع كل سطر: دقيقة لشركة لها 239 ألفاً */
const NUMBER = sql<string>`coalesce((select p.number from ${seen} p
  where p.shipment_id = ${qualified(carrierLines.shipmentId)}), '')`;

export class PortalAccounts {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** ما ينتظر عملاً، وحسابها لمن يراه */
  home(user: CarrierUser): Promise<PortalHome> {
    return this.#db.asCarrier(user, async (tx) => {
      const counts = await countsOf(tx);
      const prices = await tx
        .select({ governorate: carrierPrices.governorate })
        .from(carrierPrices)
        .where(eq(carrierPrices.carrierId, user.carrierId))
        .orderBy(asc(carrierPrices.governorate));
      const governorates = prices.map(({ governorate }) => governorate);
      if (user.job !== "manager") return { counts, governorates, account: null, asked: 0 };
      return {
        ...{ counts, governorates },
        account: await accountOf(tx, user),
        asked: (await questionsOf(tx, user.carrierId)).asked,
      };
    });
  }

  account(user: CarrierUser): Promise<PortalAccount> {
    return this.#db.asCarrier(user, (tx) => accountOf(tx, user));
  }

  lines(
    user: CarrierUser,
    { filter, settlementId, cursor }: z.output<typeof carrierLinesQuery>,
    size = PAGE,
  ): Promise<{ items: CarrierLine[]; nextCursor: number | null }> {
    return this.#db.asCarrier(user, async (tx) => {
      const rows = await tx
        .select({ line: carrierLines, number: NUMBER })
        .from(carrierLines)
        .where(
          and(
            LINES_IN[filter],
            settlementId ? eq(carrierLines.settlementId, settlementId) : undefined,
            cursor ? lt(carrierLines.id, cursor) : undefined,
          ),
        )
        .orderBy(desc(carrierLines.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ line }) => line.id, size);
      return { items: page.items.map(lineView), nextCursor: page.nextCursor };
    });
  }

  settlements(user: CarrierUser, size = PAGE): Promise<{ items: PortalSettlement[] }> {
    return this.#db.asCarrier(user, async (tx) => ({
      items: (
        await tx.select().from(carrierSettlements).orderBy(desc(carrierSettlements.id)).limit(size)
      ).map(settlementView),
    }));
  }

  /** ما عندنا في هذه الأيام، بالأعمدة التي نقرؤها إذا رفعته بعد تصحيحه */
  statement(user: CarrierUser, period: Period) {
    return this.#db.asCarrier(user, (tx) =>
      elevated(tx, () => ourStatement(tx, user.carrierId, period)),
    );
  }

  reconciliations(user: CarrierUser, cursor?: number, size = PAGE) {
    return this.#db.asCarrier(user, (tx) => listOf(tx, user.carrierId, cursor, size));
  }

  reconciliation(user: CarrierUser, id: number): Promise<ReconciliationFile> {
    return this.#db.asCarrier(user, (tx) => fileOf(tx, id, false));
  }

  rows(user: CarrierUser, id: number, query: z.output<typeof reconcileRowsQuery>, size = PAGE) {
    return this.#db.asCarrier(user, async (tx) => {
      await fileOf(tx, id, false);
      const { items, nextCursor } = await rowsOf(tx, id, query, size);
      return { items: items.map(toThem), nextCursor };
    });
  }

  async receiveFile(
    user: CarrierUser,
    { file, query }: { file: Buffer; query: z.output<typeof reconcileFileQuery> },
    meta: RequestMeta,
  ): Promise<ReconcileReceived> {
    const { carrierId, carrierName, fullName } = user;
    const carrier = await this.#db.asCarrier(user, (tx) => carrierOf(tx, carrierId));
    const read = await readTheirFile(file, carrier, query.columns);
    if ("unread" in read) return read.unread;
    const { name: fileName, columns: _, ...asked } = query;
    const signs = { actor: null, carrierUser: user, merchantId: carrierId };
    const by = { id: null, name: `${fullName}، ${carrierName}`, signs };
    const { id } = await this.#db.asCarrier(user, (tx) =>
      elevated(tx, async () => {
        if (read.headers) await saveCarrier(tx, carrierId, { statementHeaders: read.headers });
        return start(tx, carrier, { ...asked, source: "file", fileName, by, meta }, read.lines);
      }),
    );
    return { id, headers: [], columns: {} };
  }

  /** وافقت على رقمنا فانتهى الفرق، أو كتبت جوابها فيقرؤه من يتابع */
  answer(
    user: CarrierUser,
    rowId: number,
    { agrees, note }: z.output<typeof portalAnswerBody>,
    meta: RequestMeta,
  ): Promise<ReconcileRow> {
    return this.#db.asCarrier(user, async (tx) => {
      const rows = carrierReconciliationRows;
      if ((await tx.$count(rows, eq(rows.id, rowId))) === 0) throw notFound("السطر");
      return elevated(tx, async () => {
        const before = await onlyRowOf(tx, rowId);
        if (before.outcome === "matched" || !AWAITS_THEM.includes(before.step)) {
          throw new AppError(409, "changed", "انتهى هذا الفرق قبل أن تجيب. راجعه من جديد");
        }
        const step = agrees ? ("ours" as const) : ("answered" as const);
        const [after] = await tx
          .update(rows)
          .set({ step, answer: note, answerByName: user.fullName, answerAt: sql`now()` })
          .where(eq(rows.id, rowId))
          .returning();
        await writeAudit(tx, meta, {
          ...{ actor: null, carrierUser: user, merchantId: user.carrierId },
          action: "carrier.difference_answered",
          entity: { id: user.carrierId, label: user.carrierName },
          before: { gapStep: RECONCILE_STEPS[before.step] },
          after: { shipment: before.number, gapStep: RECONCILE_STEPS[step], note },
        });
        return toThem(rowView(after ?? before));
      });
    });
  }
}

const AWAITS_THEM: readonly string[] = ["open", "asked", "answered"];

/** من كتب السؤال من موظفينا، وما يستطيعه في السطر، شأننا نحن */
const toThem = (row: ReconcileRow): ReconcileRow => ({ ...row, noteByName: null, canHold: false });

async function accountOf(tx: Tx, { carrierId }: CarrierUser): Promise<PortalAccount> {
  const money = (await moneyOf(tx, [carrierId])).get(carrierId);
  if (!money) throw notFound("الحساب");
  return {
    ...{ youOwe: money.theyOwe, weOwe: money.weOwe, disputed: money.disputed },
    ...{ cash: money.theirCash, fee: money.theirFee, other: money.other },
  };
}

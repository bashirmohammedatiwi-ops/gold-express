/** التغييرات كما تُعرض: على شحنتها، وفي قائمة ما ينتظر التأكيد */
import {
  ASKED_KINDS,
  type ChangeKind,
  type ChangeList,
  type ChangeOption,
  can,
  type changeListQuery,
  changeVerdict,
  maskPhone,
  type ShipmentChange,
  type ShipmentChanges,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { shipmentChanges, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { CASH_NOT_COUNTED, countsCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches, shipmentsInScope } from "../../lib/scope.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { currentValue, situationOf } from "./change-facts.ts";
import { isPhone } from "./change-file.ts";
import { mayAnswer, mayDecide } from "./change-rules.ts";

const SHOWN = 20;

export class ChangeViewService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    actor: Actor,
    { view, branchId, cursor }: z.output<typeof changeListQuery>,
    size = PAGE,
  ): Promise<ChangeList> {
    return this.#db.asActor(actor, async (tx) => {
      // ما ينتظر يبدأ بأقدمه، والسجل بأحدثه
      const newestFirst = view === "all";
      const after = newestFirst ? lt : gt;
      const rows = await read(
        actor,
        tx,
        and(
          inBranches(actor, shipmentChanges.branchId),
          branchId ? eq(shipmentChanges.branchId, branchId) : undefined,
          newestFirst ? undefined : eq(shipmentChanges.status, view),
          cursor ? after(shipmentChanges.id, cursor) : undefined,
        ),
        newestFirst ? desc(shipmentChanges.id) : asc(shipmentChanges.id),
        size + 1,
      );
      const page = pageOf(rows, ({ change }) => change.id, size);
      return { ...page, items: page.items.map((row) => toChange(actor, row)) };
    });
  }

  ofShipment(actor: Actor, number: string): Promise<ShipmentChanges> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select()
        .from(shipments)
        .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
      if (!row) throw notFound("الشحنة");
      const items = await read(
        actor,
        tx,
        eq(shipmentChanges.shipmentId, row.id),
        desc(shipmentChanges.id),
        SHOWN,
      );
      const { facts, dateFrom } = await situationOf(tx, row);
      return {
        items: items.map((item) => toChange(actor, item)),
        options: can(actor, "shipments.follow_up")
          ? ASKED_KINDS.map(
              (kind): ChangeOption => ({
                kind,
                ...changeVerdict(kind, facts),
                current: hidePhone(actor, kind, currentValue(kind, row)),
              }),
            )
          : [],
        dates: { from: dateFrom, until: facts.dateUntil },
      };
    });
  }
}

interface Read {
  change: typeof shipmentChanges.$inferSelect;
  shipment: Pick<
    ShipmentRow,
    "number" | "merchantName" | "recipientName" | "holderName" | "holderUserId"
  >;
  branchName: string;
  isAmountHidden: boolean;
}
const read = (
  actor: Actor,
  tx: Tx,
  where: SQL | undefined,
  order: SQL,
  limit: number,
): Promise<Read[]> =>
  tx
    .select({
      change: shipmentChanges,
      shipment: {
        number: shipments.number,
        merchantName: shipments.merchantName,
        recipientName: shipments.recipientName,
        holderName: shipments.holderName,
        holderUserId: shipments.holderUserId,
      },
      branchName: branchNameOf(shipmentChanges.branchId),
      isAmountHidden: countsCash(actor) ? CASH_NOT_COUNTED : sql<boolean>`false`,
    })
    .from(shipmentChanges)
    .innerJoin(shipments, eq(shipments.id, shipmentChanges.shipmentId))
    .where(where)
    .orderBy(order)
    .limit(limit);

const hidePhone = (actor: Actor, kind: ChangeKind, value: string | null): string | null =>
  value !== null && isPhone(kind) && !actor.seesPhones ? maskPhone(value) : value;

function toChange(
  actor: Actor,
  { change, shipment, branchName, isAmountHidden }: Read,
): ShipmentChange {
  const isHidden = change.kind === "amount" && isAmountHidden;
  const { id, kind, asker, reason, status, place, dueAt, trouble, answerNote } = change;
  const { holderUserId, holderName, ...parcel } = shipment;
  const isWaiting = status === "waiting";
  return {
    ...{ id, kind, asker, reason, status, place, trouble, answerNote, branchName },
    ...parcel,
    before: isHidden ? null : hidePhone(actor, kind, change.before),
    after: isHidden ? null : hidePhone(actor, kind, change.after),
    askedAt: change.askedAt.toISOString(),
    askedByName: change.askedByName,
    isByAssistant: change.byAssistant,
    holderName: place === "courier" || place === "road" ? holderName : null,
    dueAt: dueAt?.toISOString() ?? null,
    isLate: isWaiting && dueAt !== null && dueAt < new Date(),
    answeredAt: change.answeredAt?.toISOString() ?? null,
    answeredByName: change.answeredByName,
    mayAnswer: mayAnswer(actor, { holderUserId }, change),
    decidedByName: change.decidedByName,
    decisionNote: change.decisionNote,
    mayDecide: mayDecide(actor, change),
  };
}

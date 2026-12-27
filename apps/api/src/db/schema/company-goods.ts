/** بضاعة صارت للشركة، وقراراتها، وما حدث لها، وصورها */
import {
  GOODS_ACTION_CODES,
  GOODS_DECISION_STATUS_CODES,
  GOODS_KIND_CODES,
  GOODS_STATUS_CODES,
  GOODS_STEP_CODES,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { carriers } from "./carriers.ts";
import { cases } from "./cases.ts";
import { amount, createdAt, instant } from "./columns.ts";
import { compensations } from "./compensations.ts";
import { merchants } from "./merchants.ts";
import { branches } from "./organization.ts";
import { photos } from "./photos.ts";
import { shipments } from "./shipments.ts";
import { users } from "./users.ts";

export const companyGoods = pgTable(
  "company_goods",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    kind: text("kind", { enum: GOODS_KIND_CODES }).notNull(),
    status: text("status", { enum: GOODS_STATUS_CODES }).notNull(),
    shipmentId: bigint("shipment_id", { mode: "number" })
      .notNull()
      .references(() => shipments.id),
    merchantId: integer("merchant_id")
      .notNull()
      .references(() => merchants.id),
    merchantName: text("merchant_name").notNull(),
    /** الفرع الذي حمل مصروفها، ويُسجل باسمه ثمنها */
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    /** ما دفعناه عنها. يزيد إذا قُبل اعتراض تاجرها */
    cost: amount("cost").notNull(),
    /** القضية التي دفعنا فيها */
    caseId: integer("case_id")
      .notNull()
      .references(() => cases.id),
    /** null لقطع باقية: دفعنا فرقاً لا تعويضاً */
    compensationId: integer("compensation_id").references(() => compensations.id),
    /** عندها القطع الباقية */
    carrierId: integer("carrier_id").references(() => carriers.merchantId),
    createdAt: createdAt(),
    arriveBy: instant("arrive_by"),
    lateCaseId: integer("late_case_id").references(() => cases.id),
    heldAtId: integer("held_at_id").references(() => branches.id),
    storedAt: instant("stored_at"),
    /** من وجدها أو استلمها. بعهدته، فلا يقرر فيها */
    keptBy: uuid("kept_by").references(() => users.id),
    keptByName: text("kept_by_name"),
    /** ينتهي عنده حق تاجرها في الاعتراض، ومنه يُحسب تأخر القرار */
    freeAt: instant("free_at"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    uniqueIndex("company_goods_compensation").on(t.compensationId),
    uniqueIndex("company_goods_leftover").on(t.shipmentId).where(sql`${t.kind} = 'leftover'`),
    index("company_goods_shipment_idx").on(t.shipmentId),
    index("company_goods_case_idx").on(t.caseId),
    index("company_goods_late_case_idx").on(t.lateCaseId).where(sql`${t.lateCaseId} is not null`),
    index("company_goods_status_idx").on(t.status, t.id),
    index("company_goods_branch_idx").on(t.branchId, t.id),
    index("company_goods_held_at_idx").on(t.heldAtId, t.id),
    index("company_goods_arriving_idx")
      .on(t.arriveBy)
      .where(sql`${t.status} = 'awaited' and ${t.lateCaseId} is null`),
    index("company_goods_free_idx").on(t.freeAt).where(sql`${t.status} = 'stored'`),
    check("company_goods_cost", sql`${t.cost} > 0`),
    check("company_goods_paid_by", sql`(${t.kind} = 'leftover') = (${t.compensationId} is null)`),
    check(
      "company_goods_stored",
      sql`${t.status} not in ('stored', 'theirs', 'sold', 'destroyed')
        or (${t.heldAtId} is not null and ${t.storedAt} is not null)`,
    ),
  ],
);

export const goodsDecisions = pgTable(
  "goods_decisions",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    goodsId: integer("goods_id")
      .notNull()
      .references(() => companyGoods.id),
    action: text("action", { enum: GOODS_ACTION_CODES }).notNull(),
    status: text("status", { enum: GOODS_DECISION_STATUS_CODES }).notNull().default("waiting"),
    note: text("note").notNull(),
    isIntact: boolean("is_intact").notNull(),
    isPerishable: boolean("is_perishable").notNull(),
    quotes: integer("quotes").array().notNull(),
    price: amount("price"),
    neededPeople: smallint("needed_people").notNull(),
    proposedBy: uuid("proposed_by")
      .notNull()
      .references(() => users.id),
    proposedByName: text("proposed_by_name").notNull(),
    createdAt: createdAt(),
    approvedAt: instant("approved_at"),
    buyerName: text("buyer_name"),
    buyerPhone: text("buyer_phone"),
    soldFor: amount("sold_for"),
    /** من استلم ثمنها، أو أتلفها في الفرع */
    doneBy: uuid("done_by").references(() => users.id),
    doneByName: text("done_by_name"),
    doneAt: instant("done_at"),
    /** وقّع محضر الإتلاف معه، وهو من خارج الفرع */
    witnessedBy: uuid("witnessed_by").references(() => users.id),
    witnessedByName: text("witnessed_by_name"),
    endedAt: instant("ended_at"),
  },
  (t) => [
    uniqueIndex("goods_decisions_one_live")
      .on(t.goodsId)
      .where(sql`${t.status} in ('waiting', 'approved')`),
    index("goods_decisions_goods_idx").on(t.goodsId, t.id),
    check("goods_decisions_priced", sql`(${t.action} = 'sell') = (${t.price} is not null)`),
    check(
      "goods_decisions_done",
      sql`${t.status} <> 'done' or (${t.doneBy} is not null and case ${t.action}
        when 'sell' then ${t.soldFor} >= ${t.price} and ${t.buyerPhone} is not null
        else ${t.witnessedBy} is not null and ${t.witnessedBy} <> ${t.doneBy} end)`,
    ),
  ],
);

/** تُضاف فقط */
export const goodsEvents = pgTable(
  "goods_events",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    goodsId: integer("goods_id")
      .notNull()
      .references(() => companyGoods.id),
    decisionId: integer("decision_id").references(() => goodsDecisions.id),
    step: text("step", { enum: GOODS_STEP_CODES }).notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    actorName: text("actor_name"),
    note: text("note"),
    at: createdAt(),
  },
  (t) => [index("goods_events_goods_idx").on(t.goodsId, t.id)],
);

export const goodsPhotos = pgTable(
  "goods_photos",
  {
    photoId: integer("photo_id")
      .primaryKey()
      .references(() => photos.id),
    goodsId: integer("goods_id")
      .notNull()
      .references(() => companyGoods.id),
    /** محضر إتلافها. null لصور البضاعة نفسها */
    decisionId: integer("decision_id").references(() => goodsDecisions.id),
  },
  (t) => [index("goods_photos_goods_idx").on(t.goodsId)],
);

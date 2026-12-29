/** الطرق إلى الشحنات: كل طريق له فهرسه، ونجمعها بـ union، لأن or يدفع القاعدة إلى المرور على ملايين الشحنات */
import {
  addDays,
  COUNTED_SHIPMENTS,
  dayOfText,
  isShipmentNumber,
  type MoneyFilter,
  normalizeCode,
  normalizeIraqiMobile,
  type ShipmentFilters,
  toLatinDigits,
} from "@dahab/shared";
import { and, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { shipmentEvents, shipments, storeEntries } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion, escapeLike, IS_DELIVERED, IS_OPEN } from "../../lib/scope.ts";
import { isMany, latestPaid, moneyOf, pathToMoney, UNTIL_ENOUGH } from "./money-place.ts";
import { isEntryOf, onDays } from "./shipment-filters.ts";

export type Filters = Omit<ShipmentFilters, "q">;

/**
 * مع فلتر آخر قد تسقط أحدث الشحنات، فنأخذ من كل طريق أكثر مما يُعرض.
 * بقدر ما يعدّه المجموع، فلا يقول واحدة والقائمة فارغة.
 */
export const FILTERED_DEPTH = COUNTED_SHIPMENTS + 1;

/** كم نأخذ من كل طريق بحث، وقبل أي شحنة */
interface Slice {
  depth: number;
  before: number | undefined;
}
const latestFirst = ({ depth, before }: Slice, id: SQL) => ({
  where: before === undefined ? sql`true` : sql`${id} < ${before}`,
  end: sql`order by ${id} desc limit ${depth}`,
});

/** الشحنة برقمها عندنا، أو في النظام القديم، أو رقم وصل تاجرها */
function numbered(q: string): SQL[] {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const paths = [
    sql`select id from shipments where reference = ${text}`,
    sql`select id from shipments where old_number = ${normalizeCode(q)}`,
  ];
  if (isShipmentNumber(compact)) {
    paths.push(sql`select id from shipments where number = ${compact}`);
  }
  return paths;
}
export const idsNumbered = (q: string): SQL => sql`(${sql.join(numbered(q), sql` union `)})`;

/** كل ما قد يعنيه النص المكتوب في خانة البحث */
export function matching(actor: Actor, q: string, slice: Slice): SQL {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const phone = normalizeIraqiMobile(q);
  const paths = numbered(q);
  if (phone) {
    const { where, end } = latestFirst(slice, sql`id`);
    for (const column of [sql`recipient_phone`, sql`recipient_phone2`]) {
      paths.push(sql`(select id from shipments where ${column} = ${phone} and ${where} ${end})`);
    }
  }
  if (!/^\d+$/.test(compact) && text.length >= 2) {
    paths.push(...ofMerchantNamed(actor, `%${escapeLike(text)}%`, slice));
  }
  return sql`(${sql.join(paths, sql` union `)})`;
}

/**
 * آخر شحنات كل تاجر يطابق اسمه. لمن نطاقه أضيق من الشركة نبدأ من فروعه،
 * وإلا مررنا على كل شحنات التاجر في الفروع الأخرى بحثاً عن القليل الذي يراه.
 */
function ofMerchantNamed(actor: Actor, name: string, slice: Slice): SQL[] {
  const { where: inSlice, end } = latestFirst(slice, sql`s.id`);
  const latest = (merchantIds: SQL, where: SQL) => sql`select recent.id
    from (${merchantIds}) as m(id)
    cross join lateral (select s.id from shipments s
      where s.merchant_id = m.id and ${where} and ${inSlice} ${end}) recent`;
  const named = sql`select * from merchant_ids_named(${name})`;
  if (actor.scope === "company") return [latest(named, sql`true`)];
  const mine = sql`select id from merchants where name ilike ${name} order by id desc limit 100`;
  const branchIds = sql`any ((select app_branch_ids())::integer[])`;
  return [
    latest(mine, sql`s.origin_branch_id = ${branchIds}`),
    latest(named, sql`s.destination_branch_id = ${branchIds}`),
    sql`select id from shipments where current_branch_id = ${branchIds} and ${IS_OPEN}
      and merchant_id in (${named})`,
  ];
}

/** عمود فرع في الشحنة، والفروع المطلوبة فيه */
interface Place {
  column: PgColumn;
  branches: SQL;
}
const { originBranchId, destinationBranchId, currentBranchId, nextBranchId } = shipments;
const at = (branches: SQL, ...columns: PgColumn[]): Place[] =>
  columns.map((column) => ({ column, branches }));
const one = (branchId: number) => sql`select ${branchId}::integer`;

/** أضيق مكان يحدده الطلب أو نطاق صاحبه. فارغ: كل الشركة */
export function placesOf(actor: Actor, { atBranchId, branchId, regionId }: Filters): Place[] {
  if (atBranchId) return at(one(atBranchId), currentBranchId);
  if (branchId) return at(one(branchId), originBranchId, destinationBranchId);
  if (regionId) return at(sql`${branchIdsOfRegion(regionId)}`, currentBranchId);
  const everyWay = [originBranchId, destinationBranchId, currentBranchId, nextBranchId];
  if (actor.scope === "region" && actor.regionId !== null) {
    return at(sql`${branchIdsOfRegion(actor.regionId)}`, ...everyWay);
  }
  if (actor.scope === "branch" && actor.branchId !== null) {
    return at(one(actor.branchId), ...everyWay);
  }
  return [];
}

type Check = (id: SQL) => SQL;

/**
 * check غالٍ على كل شحنة، فيُسأل بعد أن تُقرأ شحنات الفرع من فهرسه مرتبة. ومع بقية الشروط
 * تظنه القاعدة أغلى من قراءة ما سلّمته الشركة كلها، فتقرؤه لكل عمود. و«سُلّمت» معه، فلو سبقته
 * لقرأت كل ما سلّمه الفرع ورتبته.
 */
const ofEach = (places: Place[], where: SQL | undefined, depth: number, check?: Check) =>
  places.map(({ column, branches }) => {
    const latest = sql`select ${shipments.id}, ${IS_DELIVERED} as is_delivered from ${shipments}
      where ${column} = place.id and ${where} order by ${shipments.id} desc`;
    const recent = check
      ? sql`select own.id from (${latest} offset 0) as own where own.is_delivered and ${check(sql`own.id`)}
          order by own.id desc limit ${depth}`
      : sql`${latest} limit ${depth}`;
    return sql`(select recent.id from (${branches}) as place(id) cross join lateral (${recent}) recent)`;
  });

/**
 * آخر شحنات كل فرع، من فهرس كل عمود وحده. فرع جديد له عشر شحنات
 * لا نجدها بالمرور على آخر ما في الشركة.
 */
export const latestAt = (places: Place[], where: SQL | undefined, depth: number) =>
  places.length === 0 ? undefined : unionOf(ofEach(places, where, depth));
const unionOf = (ways: SQL[]): SQL => sql`(${sql.join(ways, sql` union `)})`;

/**
 * للعد وحده: نتوقف حين نبلغ أكثر ما يُعد، ولا نرتب شحنات كل فروع الإقليم.
 * الشحنة قد تأتي من كل عمود مرة، فنأخذ العدد مضروباً بالأعمدة.
 */
export function someAt(places: Place[], where: SQL | undefined, depth: number): SQL | undefined {
  if (places.length === 0) return undefined;
  return sql`(select id from (${sql.join(ofEach(places, where, depth), sql` union all `)}) as every_way(id)
    limit ${depth * places.length})`;
}

/** في العمود الواحد لا تتكرر الشحنة بين الفروع. إذا كفى العمود الأول للعد فلا حاجة لبقية الأعمدة.
 * لا نستعمل هذا الاختصار عند إخفاء النقد لأن عدد المخفي يعتمد على عينة الشحنات نفسها. */
export function enoughAt(places: Place[], where: SQL | undefined, depth: number): SQL | undefined {
  if (places.length < 2) return someAt(places, where, depth);
  const [first, ...rest] = ofEach(places, where, depth);
  return sql`(with initial as materialized (${first} limit ${depth})
    select id from initial
    union all
    select id from (${sql.join(rest, sql` union all `)}) as remaining(id)
    where (select count(*) from initial) < ${depth}
    limit ${depth * places.length})`;
}

const isOfOneBranch = (actor: Actor, { atBranchId, branchId }: Filters): boolean =>
  actor.scope === "branch" || atBranchId !== undefined || branchId !== undefined;

/** طريق يبدأ من فلتر له فهرسه. ما فحصه بنفسه لا يبقى في left، فلا يُفحص مرتين */
interface Path {
  left: Filters;
  latest: (where: SQL | undefined, depth: number) => SQL;
}

/** الكثير في فرع واحد نمر على شحناته هو: الجديد منها قليل كله */
function pathOfMoney(actor: Actor, filters: Filters, money: MoneyFilter): Path | undefined {
  const left = { ...filters, money: undefined };
  const isOne = isOfOneBranch(actor, filters);
  if (isOne && isMany(money)) {
    const places = placesOf(actor, filters);
    return {
      left,
      latest: (where, depth) => unionOf(ofEach(places, where, depth, (id) => moneyOf(id, money))),
    };
  }
  // شحنة لها حقان لا تكون «دُفع» إلا بدفعهما، فيبقى شرطها
  if (money === "paid") {
    return isOne && isBroad(filters) ? undefined : { left: filters, latest: latestPaid };
  }
  // تسليم يومين خمسون ألفاً، وما لم ينته أمره في الشركة مئات الآلاف: تُقرأ أيامه ويُسأل عن مالها
  if (money === "customer" || (isMany(money) && isOfFewDays(filters))) return undefined;
  const { atBranchId, branchId, regionId, money: _, ...narrow } = filters;
  const isNarrow = Object.values(narrow).some((value) => value !== undefined);
  return { left, latest: pathToMoney(money, isNarrow) };
}

/** أكثر ما يُرتَّب كله من الأيام. فوقها المرور من الأحدث أسرع، فالشحنات كثيرة */
const SORTED_DAYS = 7;
const isShort = (from: string | undefined, to = dayOfText("today")): boolean =>
  from !== undefined && to < addDays(from, SORTED_DAYS);
const isOfFewDays = (filters: Filters): boolean =>
  isShort(filters.deliveredFrom, filters.deliveredTo) ||
  isShort(filters.movedFrom, filters.movedTo) ||
  isShort(filters.endedFrom, filters.endedTo) ||
  isShort(filters.outFrom, filters.outTo);

/** ما دخل مخزن فرع: من يرى قليلاً منه كانت القاعدة تمر على شحنات الشركة كلها لتملأ له الصفحة */
function pathOfPassed({ passedBranchId, ...left }: Filters): Path | undefined {
  if (passedBranchId === undefined) return undefined;
  return {
    left,
    latest: (where, depth) => sql`(select entry.id from (
        select e.shipment_id as id from ${shipmentEvents} e where ${isEntryOf(passedBranchId)}
        group by e.shipment_id order by e.shipment_id desc limit ${UNTIL_ENOUGH}) as entry
      where exists (select from ${shipments}
        where ${and(sql`${shipments.id} = entry.id`, where)} offset 0)
      order by entry.id desc limit ${depth})`,
  };
}

/**
 * ما مالُه لم ينته أمره، ثم ما سُلّم أو تحرك أو دخل المخزن في أيام قليلة.
 * جمع الصفر في الترتيب يمنع القاعدة من المرور بالأرقام على كل ما أُضيف بعد هذه الأيام.
 */
export function pathOf(actor: Actor, filters: Filters): Path | undefined {
  const { money, storedFrom, storedTo, ...others } = filters;
  const toMoney = money && pathOfMoney(actor, filters, money);
  if (toMoney) return toMoney;
  if (isOfFewDays(others)) {
    return {
      left: filters,
      latest: (where, depth) =>
        sql`(select ${shipments.id} from ${shipments} where ${where} 
          order by ${shipments.id} + 0 desc limit ${depth})`,
    };
  }
  if (!isShort(storedFrom, storedTo)) return pathOfPassed(filters);
  const entered = and(...onDays(storeEntries.at, storedFrom, storedTo));
  return {
    left: { ...others, money },
    // نرتب ثم نفحص شحنة شحنة حتى يكفي العدد. offset 0 يمنع القاعدة من قراءة شحنات الإقليم كلها أولاً
    latest: (where, depth) => sql`(select entry.id from (
        select ${storeEntries.shipmentId} as id from ${storeEntries} where ${entered}
        order by ${storeEntries.shipmentId} + 0 desc offset 0) as entry
      where exists (select from ${shipments}
        where ${and(sql`${shipments.id} = entry.id`, where)} offset 0)
      limit ${depth})`,
  };
}

/**
 * المرور من فروعه يسبق غيره حين لا يضيّق الفلتر شيئاً: لا فلتر سوى المكان والأيام،
 * أو «سُلّمت» و«دُفع للتاجر» وهي أكثر الشحنات.
 * ما سواهما نادر في الفرع وله فهرسه، فالمرور من كل فرع يقرأ شحناته كلها بحثاً عن القليل.
 */
export function isBroad({ status, outcome, ...filters }: Filters): boolean {
  if (status !== undefined && status !== "delivered") return false;
  if (outcome !== undefined && outcome !== "delivered") return false;
  const { atBranchId, branchId, regionId, createdFrom, createdTo, ...rest } = filters;
  // أيام التسليم والحركة لها فهرسها. الشحنة قد تُسلَّم بعد شهر من إضافتها، فلا يحد المرور من الفروع أول
  const { deliveredTo, movedTo, endedTo, storedFrom, storedTo, money, ...narrow } = rest;
  if (money === "customer") return false;
  return Object.values(narrow).every((value) => value === undefined);
}

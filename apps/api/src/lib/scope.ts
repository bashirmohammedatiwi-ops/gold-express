import { LATE_HOURS } from "@dahab/shared";
import { and, eq, getTableName, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { elevated, type Tx } from "../db/client.ts";
import {
  type auditEntries,
  auditLog,
  branches,
  exportFiles,
  merchants,
  shipments,
  stores,
  users,
} from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import type { Member } from "./member.ts";

/**
 * شروط النطاق في السيرفر. القاعدة تفرض الشروط نفسها بشكل مستقل (انظر سياسات RLS في الترحيلات)،
 * فلا يكفي خطأ واحد في أي منهما لكشف بيانات فرع آخر.
 */
const nothing = sql`false`;

export const branchIdsOfRegion = (regionId: number) =>
  sql`(select b.id from branches b where b.region_id = ${regionId})`;

export function branchesInScope(actor: Actor): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    return actor.regionId === null ? nothing : eq(branches.regionId, actor.regionId);
  }
  return actor.branchId === null ? nothing : eq(branches.id, actor.branchId);
}

/** لجدول قد يخص صفُّه إقليماً أو فرعاً */
function inPlace(actor: Actor, table: { regionId: PgColumn; branchId: PgColumn }) {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    if (actor.regionId === null) return nothing;
    return or(
      eq(table.regionId, actor.regionId),
      inArray(table.branchId, branchIdsOfRegion(actor.regionId)),
    );
  }
  return actor.branchId === null ? nothing : eq(table.branchId, actor.branchId);
}
type AuditTable = typeof auditLog | typeof auditEntries;
export const usersInScope = (actor: Actor): SQL | undefined => inPlace(actor, users);
export const auditInScope = (actor: Actor, log: AuditTable = auditLog): SQL | undefined =>
  inPlace(actor, log);
export const exportFilesInScope = (actor: Actor): SQL | undefined => inPlace(actor, exportFiles);

/** شرط نطاق لأي جدول فيه عمود فرع واحد */
export function inBranches(actor: Actor, column: PgColumn): SQL | undefined {
  if (actor.scope === "company") return undefined;
  if (actor.scope === "region") {
    return actor.regionId === null ? nothing : inArray(column, branchIdsOfRegion(actor.regionId));
  }
  return actor.branchId === null ? nothing : eq(column, actor.branchId);
}

/** التاجر يخص فرعه، وكل فرع فيه متجر له */
export const merchantsInScope = (actor: Actor): SQL | undefined =>
  actor.scope === "company"
    ? undefined
    : or(
        inBranches(actor, merchants.branchId),
        sql`${merchants.id} in (select ${stores.merchantId} from ${stores}
          where ${inBranches(actor, stores.branchId)})`,
      );

/** الشحنة تخص كل فرع تمر به */
export const shipmentsInScope = (actor: Actor): SQL | undefined =>
  actor.scope === "company"
    ? undefined
    : or(
        inBranches(actor, shipments.originBranchId),
        inBranches(actor, shipments.destinationBranchId),
        inBranches(actor, shipments.currentBranchId),
        inBranches(actor, shipments.nextBranchId),
      );

/** شحنات متاجر الموظف عند التاجر. من لا متجر له يرى ما ليس له متجر: تاجره بلا متاجر */
export const shipmentsOfMember = (member: Member): SQL | undefined =>
  and(eq(shipments.merchantId, member.merchantId), inStoresOf(member));

/** متاجره وحدها، وما كتبه وحده إن كان كذلك. التاجر نفسه يُشترط معها */
export const inStoresOf = (member: Member): SQL | undefined =>
  and(
    member.allStores
      ? undefined
      : member.storeIds.length > 0
        ? inArray(shipments.storeId, [...member.storeIds])
        : isNull(shipments.storeId),
    member.onlyOwn ? eq(shipments.createdByMember, member.id) : undefined,
    member.governorates.length > 0
      ? inArray(shipments.governorate, [...member.governorates])
      : undefined,
  );

/** المتجر نفسه، أو كلاهما بلا متجر */
export const sameStore = (column: PgColumn, storeId: number | null): SQL =>
  storeId === null ? isNull(column) : eq(column, storeId);

/** اسم أي فرع، حتى خارج النطاق. لا يكشف غير الاسم. null إذا كان العمود فارغاً */
export const branchNameOf = <C extends PgColumn>(column: C) =>
  sql<
    C["_"]["notNull"] extends true ? string : string | null
  >`(select d.name from branch_directory d where d.id = ${qualified(column)})`;

/** رمزه القصير، يُكتب كبيراً على الملصق */
export const branchCodeOf = (column: PgColumn) =>
  sql<string | null>`(select d.code from branch_directory d where d.id = ${qualified(column)})`;

/**
 * فرع يختاره المستخدم وجهة، ولو كان خارج نطاقه. null إذا لم يوجد أو توقف.
 * يبقى مقفولاً حتى تنتهي المعاملة: من يغلقه ينتظرها ثم يعدّ ما دخله، ومن سبقه الإغلاق يُرفض.
 */
export async function openBranchName(tx: Tx, id: number): Promise<string | null> {
  const [branch] = await elevated(tx, () =>
    tx
      .select({ name: branches.name })
      .from(branches)
      .where(and(eq(branches.id, id), branches.isActive))
      .for("key share"),
  );
  return branch?.name ?? null;
}

/** اسم العمود مع جدوله دائماً، لأن الاستعلام الفرعي قد يحمل عموداً بالاسم نفسه */
export const qualified = (column: PgColumn) =>
  sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** سُلّمت كلها أو قسم منها. كما كُتب في الفهرس، فيُستعمل */
export const IS_DELIVERED = sql`${shipments.status} in ('delivered', 'partially_delivered')`;

/** مكتوبة بالحرف حتى تطابق فهرس الشحنات المفتوحة */
export const IS_OPEN = sql`${shipments.status} in
  ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')`;

/** سيأخذها المندوب: لم نستلمها، ولم يُبقها التاجر عنده */
export const IS_READY = sql`(${shipments.status} = 'new' and ${shipments.heldBackAt} is null)`;

/** لم يقل أحد إن ملصقها خرج من الطابعة: التاجر من بوابته وتطبيقه، أو موظفنا من لوحته */
export const IS_UNPRINTED = sql`(${IS_READY} and ${shipments.labelPrintedAt} is null)`;

/** مفتوحة ولم تتغير حالتها منذ LATE_HOURS */
export const IS_LATE = sql`(${IS_OPEN}
  and ${shipments.statusChangedAt} < now() - make_interval(hours => ${LATE_HOURS}))`;

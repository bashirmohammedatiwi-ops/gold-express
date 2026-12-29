import {
  memberCan,
  type OwnOrderPresets,
  type OwnOrderTemplate,
  type OwnSalesChannel,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import {
  merchantSalesChannels as channels,
  stores,
  merchantOrderTemplates as templates,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore } from "../../lib/scope.ts";

const channelFields = { id: channels.id, storeId: channels.storeId, name: channels.name };
const templateFields = {
  id: templates.id,
  storeId: templates.storeId,
  name: templates.name,
  description: templates.description,
  pieces: templates.pieces,
  codAmount: templates.codAmount,
  addsFee: templates.addsFee,
  fragile: templates.fragile,
  parcelSize: templates.parcelSize,
  channelId: templates.channelId,
};

function scope(member: Member, table: typeof channels | typeof templates) {
  const permitted = member.allStores
    ? undefined
    : member.storeIds.length
      ? inArray(table.storeId, [...member.storeIds])
      : isNull(table.storeId);
  return and(eq(table.merchantId, member.merchantId), permitted, eq(table.isActive, true));
}
const personal = (member: Member) =>
  and(scope(member, templates), eq(templates.memberId, member.id));

/** لا نختار متجرًا بالنيابة عنه إذا كان يعمل في أكثر من واحد. */
async function storeOf(tx: Tx, member: Member, wanted: number | null) {
  const active = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.merchantId, member.merchantId), eq(stores.isActive, true)));
  const allowed = active.filter(({ id }) => member.allStores || member.storeIds.includes(id));
  if (wanted === null) {
    if (!active.length && (member.allStores || !member.storeIds.length)) return null;
    if (allowed.length === 1 && allowed[0]) return allowed[0].id;
    if (allowed.length > 1) throw invalidField("storeId", "اختر المتجر");
  } else if (allowed.some(({ id }) => id === wanted)) return wanted;
  throw invalidField("storeId", "المتجر غير متاح لك. اختر متجرًا آخر");
}

/** نفس المطابقة عند حفظ النموذج وعند استعمال القناة في شحنة. */
export async function requireSalesChannel(
  tx: Tx,
  member: Member,
  storeId: number | null,
  channelId: number,
): Promise<OwnSalesChannel> {
  const [channel] = await tx
    .select(channelFields)
    .from(channels)
    .where(
      and(
        scope(member, channels),
        sameStore(channels.storeId, storeId),
        eq(channels.id, channelId),
      ),
    );
  if (!channel) throw invalidField("channelId", "قناة البيع غير متاحة لهذا المتجر. اختر قناة أخرى");
  return channel;
}

function managesChannels(member: Member) {
  if (!memberCan(member, "account.own") && member.job !== "store_manager") {
    throw forbidden("يضيف قنوات البيع ويعطّلها صاحب الحساب أو مدير المتجر");
  }
}

export class MerchantPresets {
  readonly #db: Db;
  constructor(db: Db) {
    this.#db = db;
  }

  list(member: Member, wanted?: number): Promise<OwnOrderPresets> {
    return this.#db.asMember(member, async (tx) => {
      const storeId = await storeOf(tx, member, wanted ?? null);
      const available = await tx
        .select(channelFields)
        .from(channels)
        .where(and(scope(member, channels), sameStore(channels.storeId, storeId)))
        .orderBy(asc(channels.name));
      const mine = memberCan(member, "shipments.create")
        ? await tx
            .select(templateFields)
            .from(templates)
            .where(
              and(
                personal(member),
                sameStore(templates.storeId, storeId),
                memberCan(member, "fee.read") ? undefined : eq(templates.addsFee, false),
              ),
            )
            .orderBy(asc(templates.name))
        : [];
      // تُحفظ الإشارة التاريخية للقناة المعطلة، ولا يُعاد اختيارها تلقائيًا في طلب جديد.
      const ids = new Set(available.map((channel) => channel.id));
      return {
        channels: available,
        templates: mine.map((template) =>
          template.channelId !== null && !ids.has(template.channelId)
            ? { ...template, channelId: null }
            : template,
        ),
      };
    });
  }

  channel(
    member: Member,
    input: Omit<OwnSalesChannel, "id">,
    meta: RequestMeta,
  ): Promise<OwnSalesChannel> {
    managesChannels(member);
    return this.#db.asMember(member, async (tx) => {
      const storeId = await storeOf(tx, member, input.storeId);
      const [row] = await tx
        .insert(channels)
        .values({ ...input, merchantId: member.merchantId, storeId })
        .onConflictDoNothing()
        .returning(channelFields);
      if (!row) throw invalidField("name", "توجد قناة بهذا الاسم في المتجر. اختر اسمًا آخر");
      await log(tx, meta, member, "own_presets.channel_added", row);
      return row;
    });
  }

  template(
    member: Member,
    input: Omit<OwnOrderTemplate, "id">,
    meta: RequestMeta,
  ): Promise<OwnOrderTemplate> {
    if (input.addsFee && !memberCan(member, "fee.read"))
      throw forbidden("تحتاج صلاحية رؤية الأجرة لحفظ نموذج يضيفها");
    return this.#db.asMember(member, async (tx) => {
      const storeId = await storeOf(tx, member, input.storeId);
      if (input.channelId !== null) await requireSalesChannel(tx, member, storeId, input.channelId);
      const [row] = await tx
        .insert(templates)
        .values({ ...input, merchantId: member.merchantId, memberId: member.id, storeId })
        .onConflictDoNothing()
        .returning(templateFields);
      if (!row) throw invalidField("name", "حفظت نموذجًا بهذا الاسم في المتجر. اختر اسمًا آخر");
      await log(tx, meta, member, "own_presets.template_added", row);
      return row;
    });
  }

  disable(member: Member, kind: "channels" | "templates", id: number, meta: RequestMeta) {
    if (kind === "channels") managesChannels(member);
    return this.#db.asMember(member, async (tx) => {
      if (kind === "channels") {
        const [row] = await tx
          .update(channels)
          .set({ isActive: false })
          .where(and(scope(member, channels), eq(channels.id, id)))
          .returning(channelFields);
        if (!row) throw notFound("سجل قناة البيع");
        await log(tx, meta, member, "own_presets.channel_disabled", row);
      } else {
        const [row] = await tx
          .update(templates)
          .set({ isActive: false })
          .where(and(personal(member), eq(templates.id, id)))
          .returning(templateFields);
        if (!row) throw notFound("نموذج الطلب");
        await log(tx, meta, member, "own_presets.template_disabled", row);
      }
    });
  }
}

function log(
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action:
    | "own_presets.channel_added"
    | "own_presets.channel_disabled"
    | "own_presets.template_added"
    | "own_presets.template_disabled",
  row: OwnSalesChannel | OwnOrderTemplate,
) {
  return writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: row.id, label: row.name },
    after: { storeId: row.storeId, isActive: action.endsWith("_added") },
  });
}

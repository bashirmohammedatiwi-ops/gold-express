/** شحنات المفتاح الحقيقي. تُنشأ وتُعدّل بخدمة تطبيق التاجر نفسها، فقواعدها واحدة */
import {
  type ApiShipment,
  type ApiShipmentEdit,
  type ApiShipmentInput,
  type ApiShipmentPage,
  type ApiWarningCode,
  apiAmountsProblem,
} from "@dahab/shared";
import { and, eq, gt, or, type SQL, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore, shipmentsOfMember } from "../../lib/scope.ts";
import { openAreas } from "../areas/open-areas.ts";
import { type Label, readLabels } from "../labels/label-data.ts";
import { stepsOf } from "../merchant-shipments/own-shipment-view.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { areaFor, storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import {
  type FoundShipment,
  findApiShipment,
  findApiShipments,
  type Links,
} from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";

const isNumbered = (number: string) => eq(shipments.number, number);

export class LiveShipments implements ApiShipments {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;
  readonly #links: Links;

  constructor(db: Db, writer: OwnShipmentsWriter, links: Links) {
    this.#db = db;
    this.#writer = writer;
    this.#links = links;
  }

  async create(member: Member, input: ApiShipmentInput, meta: RequestMeta) {
    if (!member.isMerchantActive) throw new ApiProblem(403, "merchant_stopped");
    const before = await this.#sentBefore(member, input);
    if (before) return { isNew: false, shipment: before };
    try {
      const shipment = await this.#db.asMember(member, (tx) =>
        this.#insert(tx, member, input, meta),
      );
      return { isNew: true, shipment };
    } catch (error) {
      // وصل الطلب نفسه مرتين معاً، وسبقه الآخر
      if (!fromUniqueViolation(error)?.fields?.reference) throw error;
      const first = await this.#sentBefore(member, input);
      if (!first) throw error;
      return { isNew: false, shipment: first };
    }
  }

  get(member: Member, number: string): Promise<ApiShipmentPage> {
    return this.#db.asMember(member, async (tx) => {
      const { row, shipment } = await this.#find(tx, member, isNumbered(number));
      const steps = await stepsOf(tx, row);
      return { ...shipment, timeline: steps.map(({ at, title }) => ({ at, text: title })) };
    });
  }

  search(member: Member, reference: string): Promise<ApiShipment[]> {
    return this.#db.asMember(member, async (tx) => {
      const found = await findApiShipments(
        ...[tx, member, eq(shipments.reference, reference), this.#links],
      );
      return found.map(({ shipment }) => shipment);
    });
  }

  edit(member: Member, number: string, input: ApiShipmentEdit, meta: RequestMeta) {
    return this.#db.asMember(member, async (tx) => {
      const fieldsFrom = (row: ShipmentRow) => editedFields(tx, member, row, input);
      await this.#writer.editIn(tx, member, number, fieldsFrom, meta);
      return (await this.#find(tx, member, isNumbered(number))).shipment;
    });
  }

  cancel(member: Member, number: string, meta: RequestMeta): Promise<ApiShipment> {
    return this.#db.asMember(member, async (tx) => {
      await this.#writer.cancelIn(tx, member, number, meta);
      return (await this.#find(tx, member, isNumbered(number))).shipment;
    });
  }

  label(member: Member, number: string): Promise<Label> {
    return this.#db.asMember(member, async (tx) => {
      const mine = and(isNumbered(number), shipmentsOfMember(member));
      const [label] = await readLabels(tx, mine, 1);
      if (!label) throw new ApiProblem(404, "not_found");
      return label;
    });
  }

  async #insert(tx: Tx, member: Member, input: ApiShipmentInput, meta: RequestMeta) {
    const storeId = await storeFor(tx, member, input.store_id);
    const place = await areaFor(tx, member, input, await openAreas(tx));
    const warnings = await warningsBefore(tx, member, input);
    const row = await this.#writer.insertIn(
      tx,
      member,
      {
        ...{ storeId, reference: input.reference, governorate: input.province, ...place },
        ...{ recipientName: input.name, recipientPhone: input.phone },
        ...{ recipientPhone2: input.phone2, address: input.address, pieces: input.pieces },
        ...{ codAmount: input.cod_amount, declaredValue: input.declared_value },
        ...{ description: input.description, notes: input.notes },
        allowOpen: input.allow_open ?? (await opensByRule(tx, member)),
      },
      meta,
    );
    if (row.areaId === null) warnings.push("area_unknown");
    if (row.fee !== null && row.codAmount > 0 && row.codAmount < row.fee) {
      warnings.push("below_fee");
    }
    return (await this.#find(tx, member, eq(shipments.id, row.id), warnings)).shipment;
  }

  /** الشحنة الأولى بهذا الرقم من المتجر نفسه، كما هي الآن */
  #sentBefore(member: Member, { reference, store_id }: ApiShipmentInput) {
    return this.#db.asMember(member, async (tx) => {
      const storeId = await storeFor(tx, member, store_id);
      const same = and(
        eq(shipments.merchantId, member.merchantId),
        eq(shipments.reference, reference),
        sameStore(shipments.storeId, storeId),
      );
      const [found] = await findApiShipments(tx, member, same, this.#links, ["already_exists"]);
      return found?.shipment ?? null;
    });
  }

  #find(
    tx: Tx,
    member: Member,
    where: SQL,
    warnings: readonly ApiWarningCode[] = [],
  ): Promise<FoundShipment> {
    return findApiShipment(tx, member, where, this.#links, warnings);
  }
}

const opensByRule = async (tx: Tx, { merchantId }: Member): Promise<boolean> =>
  onlyRow(
    await tx
      .select({ allowOpen: merchants.allowOpen })
      .from(merchants)
      .where(eq(merchants.id, merchantId)),
  ).allowOpen;

/** أقل من هذا لا يكفي لمعرفة معتاده */
const ENOUGH_TO_COMPARE = 20;
/** تُحسب قبل الإضافة، فلا تدخل الشحنة في معتاد صاحبها */
async function warningsBefore(
  tx: Tx,
  { merchantId }: Member,
  { phone, cod_amount: cod, declared_value: value }: ApiShipmentInput,
): Promise<ApiWarningCode[]> {
  const warnings: ApiWarningCode[] = [];
  if (value === null) {
    const { rows } = await tx.execute<{ usual: string | null }>(sql`
      select case when count(*) >= ${ENOUGH_TO_COMPARE} then avg(cod_amount) end as usual
      from (select cod_amount from shipments
        where merchant_id = ${merchantId} and cod_amount > 0 order by id desc limit 100) latest`);
    const { usual } = onlyRow(rows);
    if (usual !== null && cod > 2 * Number(usual)) warnings.push("declared_value_advised");
  }
  const twins = await tx.$count(
    shipments,
    and(
      or(eq(shipments.recipientPhone, phone), eq(shipments.recipientPhone2, phone)),
      eq(shipments.merchantId, merchantId),
      eq(shipments.codAmount, cod),
      gt(shipments.createdAt, sql`now() - interval '1 day'`),
    ),
  );
  if (twins > 0) warnings.push("possible_duplicate");
  return warnings;
}

/** ما أُرسل وحده، بعد فحصه مع ما بقي من الشحنة */
async function editedFields(tx: Tx, member: Member, row: ShipmentRow, input: ApiShipmentEdit) {
  const { cod_amount = row.codAmount, declared_value = row.declaredValue } = input;
  const wrong = apiAmountsProblem({ cod_amount, declared_value });
  if (wrong) throw ApiProblem.ofFields(wrong);
  const { province, area, area_id, address } = input;
  const isMoved = [province, area, area_id].some((part) => part !== undefined);
  const place =
    isMoved || (address !== undefined && row.areaId === null)
      ? await areaFor(
          tx,
          member,
          {
            province: province ?? row.governorate,
            area: area ?? null,
            area_id: area_id ?? null,
            address: address ?? row.address,
          },
          await openAreas(tx),
        )
      : {};
  return withoutMissing({
    ...place,
    governorate: province,
    address,
    recipientName: input.name,
    recipientPhone: input.phone,
    recipientPhone2: input.phone2,
    codAmount: input.cod_amount,
    declaredValue: input.declared_value,
    pieces: input.pieces,
    description: input.description,
    notes: input.notes,
    allowOpen: input.allow_open,
  });
}

type Given<T> = { [K in keyof T]?: Exclude<T[K], undefined> };
const withoutMissing = <T extends object>(fields: T): Given<T> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Given<T>;

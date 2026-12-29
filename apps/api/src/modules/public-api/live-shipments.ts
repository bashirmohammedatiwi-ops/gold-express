/** شحنات المفتاح الحقيقي. تُنشأ وتُعدّل بخدمة تطبيق التاجر نفسها، فقواعدها واحدة */
import {
  type ApiAnswered,
  type ApiAnswerInput,
  type ApiAnswerWays,
  type ApiCounts,
  type ApiCountsQuery,
  type ApiShipment,
  type ApiShipmentEdit,
  type ApiShipmentInput,
  type ApiShipmentList,
  type ApiShipmentPage,
  type ApiShipmentsQuery,
  type ApiWarningCode,
  apiAmountsProblem,
} from "@dahab/shared";
import { and, eq, gt, inArray, or, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore, shipmentsOfMember } from "../../lib/scope.ts";
import { knownAreas } from "../areas/open-areas.ts";
import { situationOf } from "../changes/change-facts.ts";
import type { OwnChangesService } from "../changes/own-changes.service.ts";
import { type Label, readLabels } from "../labels/label-data.ts";
import { stepsOf } from "../merchant-shipments/own-shipment-view.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { waysIn } from "./answers.ts";
import { areaAfter, areaFor, storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import { countShipments, listShipments } from "./api-shipment-list.ts";
import {
  type FoundShipment,
  findApiShipment,
  findApiShipments,
  type Links,
} from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";
import { answerLive } from "./live-answers.ts";

const isNumbered = (number: string) => eq(shipments.number, number);

export class LiveShipments implements ApiShipments {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;
  readonly #links: Links;
  readonly #changes: Pick<OwnChangesService, "askIn">;

  constructor(
    db: Db,
    writer: OwnShipmentsWriter,
    links: Links,
    changes: Pick<OwnChangesService, "askIn">,
  ) {
    this.#changes = changes;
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

  list(member: Member, query: ApiShipmentsQuery): Promise<ApiShipmentList> {
    return this.#db.asMember(member, (tx) => listShipments(tx, member, query, this.#links));
  }

  counts(member: Member, query: ApiCountsQuery): Promise<ApiCounts> {
    return this.#db.asMember(member, (tx) => countShipments(tx, member, query));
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

  answerWays(member: Member, number: string): Promise<ApiAnswerWays> {
    return this.#db.asMember(member, async (tx) => {
      const { row, shipment } = await this.#find(tx, member, isNumbered(number));
      if (row.status === "new") throw new ApiProblem(409, "still_yours");
      return waysIn(shipment, await elevated(tx, () => situationOf(tx, row)));
    });
  }

  answer(
    member: Member,
    number: string,
    answer: ApiAnswerInput,
    meta: RequestMeta,
  ): Promise<ApiAnswered> {
    return this.#db.asMember(member, async (tx) => {
      const result = await answerLive(tx, member, { number, answer, meta }, this.#changes);
      return { result, shipment: (await this.#find(tx, member, isNumbered(number))).shipment };
    });
  }

  labels(member: Member, numbers: readonly string[]): Promise<Label[]> {
    return this.#db.asMember(member, async (tx) => {
      const mine = and(inArray(shipments.number, [...numbers]), shipmentsOfMember(member));
      const labels = await readLabels(tx, mine, numbers.length);
      if (labels.length < numbers.length) throw new ApiProblem(404, "not_found");
      return labels;
    });
  }

  async #insert(tx: Tx, member: Member, input: ApiShipmentInput, meta: RequestMeta) {
    const storeId = await storeFor(tx, member, input.store_id);
    const place = await areaFor(tx, member, input, await knownAreas(tx, input.province));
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
        allowOpen: input.allow_open ?? (await opensBeforePaying(tx, member.merchantId)),
      },
      meta,
      { source: "link" },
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
  const areas = await knownAreas(tx, input.province ?? row.governorate);
  const place = await areaAfter(tx, member, row, input, areas);
  return withoutMissing({
    ...place,
    governorate: input.province,
    address: input.address,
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

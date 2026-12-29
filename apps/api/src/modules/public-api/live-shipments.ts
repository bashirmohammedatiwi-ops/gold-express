/** شحنات المفتاح الحقيقي. تُنشأ وتُعدّل بخدمة تطبيق التاجر نفسها، فقواعدها واحدة */
import type {
  ApiAnswered,
  ApiAnswerInput,
  ApiAnswerWays,
  ApiCounts,
  ApiCountsQuery,
  ApiOrder,
  ApiOrderInput,
  ApiShipment,
  ApiShipmentEdit,
  ApiShipmentInput,
  ApiShipmentList,
  ApiShipmentPage,
  ApiShipmentsQuery,
  ApiWarningCode,
} from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore, shipmentsOfMember } from "../../lib/scope.ts";
import { knownAreas } from "../areas/open-areas.ts";
import { situationOf } from "../changes/change-facts.ts";
import type { OwnChangesService } from "../changes/own-changes.service.ts";
import { type Label, readLabels } from "../labels/label-data.ts";
import { stepsOf } from "../merchant-shipments/own-shipment-view.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import { insertParcels } from "../shipments/order-parcels.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { placeFromMerchant } from "../tracking/track-requests.ts";
import { deliveryPhotoFile } from "../webhooks/door-facts.ts";
import { waysIn } from "./answers.ts";
import { areaFor, storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import { countShipments, listShipments } from "./api-shipment-list.ts";
import {
  type FoundShipment,
  findApiShipment,
  findApiShipments,
  type Links,
  toApiOrder,
} from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";
import { answerLive } from "./live-answers.ts";
import { editedFields, warningsBefore } from "./live-fields.ts";

const isNumbered = (number: string) => eq(shipments.number, number);
const isFirstParcel = sql`coalesce(${shipments.parcelNo}, 1) = 1`;

type Parcel = ApiOrderInput["parcels"][number];
type Sent = Pick<ApiShipmentInput, "reference" | "store_id">;

interface LiveNeeds {
  db: Db;
  writer: OwnShipmentsWriter;
  links: Links;
  changes: Pick<OwnChangesService, "askIn">;
  /** صور التسليم */
  store: Pick<FileStore, "read">;
}

export class LiveShipments implements ApiShipments {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;
  readonly #links: Links;
  readonly #changes: Pick<OwnChangesService, "askIn">;
  readonly #store: Pick<FileStore, "read">;

  constructor({ db, writer, links, changes, store }: LiveNeeds) {
    this.#changes = changes;
    this.#db = db;
    this.#writer = writer;
    this.#links = links;
    this.#store = store;
  }

  async create(member: Member, input: ApiShipmentInput, meta: RequestMeta) {
    const { made, isNew } = await this.#once(
      member,
      () => this.#sentBefore(member, input),
      async (tx) => {
        const { rows, warnings } = await this.#insert(tx, member, input, [input], meta);
        const where = eq(shipments.id, onlyRow(rows).id);
        return (await this.#find(tx, member, where, warnings)).shipment;
      },
    );
    return { isNew, shipment: made };
  }

  async createOrder(member: Member, input: ApiOrderInput, meta: RequestMeta) {
    const { made, isNew } = await this.#once(
      member,
      () => this.#orderBefore(member, input),
      async (tx) => {
        const { rows, warnings } = await this.#insert(tx, member, input, input.parcels, meta);
        return this.#order(tx, member, rows[0]?.orderNumber ?? null, warnings);
      },
    );
    return { isNew, order: made };
  }

  /** إرسال رقم الطلب مرتين يعيد ما أُنشئ أولاً، ولو وصلا معاً */
  async #once<T>(
    member: Member,
    before: () => Promise<T | null>,
    insert: (tx: Tx) => Promise<T>,
  ): Promise<{ isNew: boolean; made: T }> {
    if (!member.isMerchantActive) throw new ApiProblem(403, "merchant_stopped");
    const known = await before();
    if (known) return { isNew: false, made: known };
    try {
      return { isNew: true, made: await this.#db.asMember(member, insert) };
    } catch (error) {
      // وصل الطلب نفسه مرتين معاً، وسبقه الآخر
      if (!fromUniqueViolation(error)?.fields?.reference) throw error;
      const first = await before();
      if (!first) throw error;
      return { isNew: false, made: first };
    }
  }

  getOrder(member: Member, number: string): Promise<ApiOrder> {
    return this.#db.asMember(member, async (tx) => {
      const { row } = await this.#find(tx, member, isNumbered(number));
      return this.#order(tx, member, row.orderNumber);
    });
  }

  get(member: Member, number: string): Promise<ApiShipmentPage> {
    return this.#db.asMember(member, async (tx) => {
      const { row, shipment } = await this.#find(tx, member, isNumbered(number));
      const steps = await stepsOf(tx, row);
      return { ...shipment, timeline: steps.map(({ at, title }) => ({ at, text: title })) };
    });
  }

  async photo(member: Member, number: string): Promise<Buffer> {
    const file = await this.#db.asMember(member, async (tx) => {
      const { row } = await this.#find(tx, member, isNumbered(number));
      return deliveryPhotoFile(tx, row);
    });
    if (file === null) throw new ApiProblem(404, "no_photo");
    return this.#store.read(file);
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

  async #insert(
    tx: Tx,
    member: Member,
    input: Omit<ApiOrderInput, "parcels">,
    parcels: readonly Parcel[],
    meta: RequestMeta,
  ): Promise<{ rows: ShipmentRow[]; warnings: ApiWarningCode[] }> {
    const storeId = await storeFor(tx, member, input.store_id);
    const place = await areaFor(tx, member, input, await knownAreas(tx, input.province));
    const warnings = await warningsBefore(tx, member, input.phone, parcels);
    const shared = {
      ...{ storeId, reference: input.reference, governorate: input.province, ...place },
      ...{ recipientName: input.name, recipientPhone: input.phone },
      ...{ recipientPhone2: input.phone2, address: input.address, notes: input.notes },
      allowOpen: input.allow_open ?? (await opensBeforePaying(tx, member.merchantId)),
    };
    const [first, ...more] = parcels.map((parcel) => ({
      ...{ codAmount: parcel.cod_amount, declaredValue: parcel.declared_value },
      ...{ pieces: parcel.pieces, description: parcel.description },
    }));
    if (!first) throw new ApiProblem(422, "parcel_count", "parcels");
    const rows = await insertParcels({ ...shared, ...first }, more, (fields, order) =>
      this.#writer.insertIn(tx, member, fields, meta, { source: "link", order }),
    );
    if (input.location) await placeFromMerchant(tx, rows, input.location);
    if (place.areaId === null) warnings.push("area_unknown");
    const cod = rows.reduce((sum, { codAmount }) => sum + codAmount, 0);
    const fee = rows.reduce((sum, row) => sum + (row.fee ?? 0), 0);
    if (cod > 0 && cod < fee) warnings.push("below_fee");
    return { rows, warnings };
  }

  /** الشحنة الأولى بهذا الرقم من المتجر نفسه، كما هي الآن. ومن طلب في عدة طرود: أول طرد */
  #sentBefore(member: Member, sent: Sent): Promise<ApiShipment | null> {
    return this.#db.asMember(member, async (tx) => {
      const found = await this.#withReference(tx, member, sent);
      return found?.shipment ?? null;
    });
  }

  #orderBefore(member: Member, input: ApiOrderInput): Promise<ApiOrder | null> {
    return this.#db.asMember(member, async (tx) => {
      const found = await this.#withReference(tx, member, input);
      if (!found) return null;
      const { orderNumber, parcelCount } = found.row;
      if (parcelCount !== input.parcels.length) {
        throw new ApiProblem(409, "reference_used", "reference");
      }
      return this.#order(tx, member, orderNumber, ["already_exists"]);
    });
  }

  async #withReference(tx: Tx, member: Member, { reference, store_id }: Sent) {
    const storeId = await storeFor(tx, member, store_id);
    const same = and(
      eq(shipments.merchantId, member.merchantId),
      eq(shipments.reference, reference),
      sameStore(shipments.storeId, storeId),
      isFirstParcel,
    );
    const [found] = await findApiShipments(tx, member, same, this.#links, ["already_exists"]);
    return found;
  }

  async #order(
    tx: Tx,
    member: Member,
    orderNumber: string | null,
    warnings: readonly ApiWarningCode[] = [],
  ): Promise<ApiOrder> {
    if (orderNumber === null) throw new ApiProblem(404, "not_an_order");
    const where = eq(shipments.orderNumber, orderNumber);
    const found = await findApiShipments(tx, member, where, this.#links);
    return toApiOrder(
      found.map(({ shipment }) => shipment),
      warnings,
    );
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

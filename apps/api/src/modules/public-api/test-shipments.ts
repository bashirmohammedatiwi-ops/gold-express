/**
 * شحنات المفتاح التجريبي: جدول وحدها، فلا تدخل مخزناً ولا حساباً ولا إحصاء.
 * تُفحص وتُسعّر كالحقيقية، ثم يحركها المبرمج بنفسه خطوة خطوة.
 */
import {
  type ApiAnswered,
  type ApiAnswerInput,
  type ApiAnswerWays,
  type ApiCounts,
  type ApiCountsQuery,
  type ApiOrder,
  type ApiOrderInput,
  type ApiShipment,
  type ApiShipmentEdit,
  type ApiShipmentInput,
  type ApiShipmentList,
  type ApiShipmentPage,
  type ApiShipmentsQuery,
  type ApiWarningCode,
  apiAmountsProblem,
  FAILURE_REASONS,
  GOVERNORATES,
  INITIAL_WORK_RULES,
  type ShipmentEventType,
  TEST_STEP_EVENTS,
  type TestStepName,
  testStateAfter,
  testStateText,
  valueToApprove,
} from "@dahab/shared";
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { type TestSaved, testShipments, testStores } from "../../db/schema/index.ts";
import { newToken } from "../../lib/crypto.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { rulesIn } from "../../lib/workplace.ts";
import { type KnownArea, knownAreas } from "../areas/open-areas.ts";
import type { Label } from "../labels/label-data.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { areaAfter, areaFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import { type Links, toApiOrder } from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";
import { answerTest, testWays } from "./test-answers.ts";
import { lockOrder, orderRows, saveOthers, settled, type TestRow } from "./test-orders.ts";
import { countTests, listTests, mine } from "./test-shipment-list.ts";
import { isTestStore, testStoreFor } from "./test-stores.ts";
import { type TestReader, tellTest, testLabel, testPhoto, viewTestRow } from "./test-view.ts";

type Amounts = Pick<TestSaved, "cod_amount" | "declared_value">;
type Price = Pick<TestSaved, "area" | "fee">;
type Parcel = ApiOrderInput["parcels"][number];
/** حالها بعد التغيير، والخبر الذي يصل نظامه عنه */
interface Change {
  shipment: TestSaved;
  event: ShipmentEventType | null;
}

export const TEST_DAYS = 30;

export class TestShipments implements ApiShipments {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;
  readonly #links: Links;

  constructor(db: Db, writer: OwnShipmentsWriter, links: Links) {
    this.#db = db;
    this.#writer = writer;
    this.#links = links;
  }

  async create(member: Member, input: ApiShipmentInput) {
    const { isNew, rows, warnings } = await this.#once(member, input, [input]);
    const reader = await this.#reader(member);
    return { isNew, shipment: viewTestRow(onlyRow(rows.slice(0, 1)), reader, warnings) };
  }

  async createOrder(member: Member, input: ApiOrderInput) {
    const { isNew, rows, warnings } = await this.#once(member, input, input.parcels);
    if (rows[0]?.shipment.order?.parcels !== input.parcels.length) {
      throw new ApiProblem(409, "reference_used", "reference");
    }
    const reader = await this.#reader(member);
    const parcels = rows.map((row) => viewTestRow(row, reader));
    return { isNew, order: toApiOrder(parcels, warnings) };
  }

  getOrder(member: Member, number: string): Promise<ApiOrder> {
    return this.#db.asMember(member, async (tx) => {
      const rows = await orderRows(tx, await find(tx, member, number));
      const reader = await this.#reader(member, tx);
      return toApiOrder(
        rows.map((row) => viewTestRow(row, reader)),
        [],
      );
    });
  }

  get(member: Member, number: string): Promise<ApiShipmentPage> {
    return this.#db.asMember(member, async (tx) => {
      const row = await find(tx, member, number);
      return { ...viewTestRow(row, await this.#reader(member, tx)), timeline: row.timeline };
    });
  }

  async photo(member: Member, number: string): Promise<Buffer> {
    const { delivery_photo_url: url } = await this.get(member, number);
    if (url === null) throw new ApiProblem(404, "no_photo");
    return testPhoto();
  }

  list(member: Member, query: ApiShipmentsQuery): Promise<ApiShipmentList> {
    return this.#db.asMember(member, async (tx) => {
      const { items, nextCursor } = await listTests(tx, member, query);
      const reader = await this.#reader(member, tx);
      return { items: items.map((row) => viewTestRow(row, reader)), next: nextCursor };
    });
  }

  counts(member: Member, query: ApiCountsQuery): Promise<ApiCounts> {
    return this.#db.asMember(member, (tx) => countTests(tx, member, query));
  }

  edit(member: Member, number: string, input: ApiShipmentEdit): Promise<ApiShipment> {
    return this.#change(member, number, async (tx, row) => {
      assertNew(row);
      const { shipment } = row;
      const { cod_amount = shipment.cod_amount, declared_value = shipment.declared_value } = input;
      const wrong = apiAmountsProblem({ cod_amount, declared_value });
      if (wrong) throw ApiProblem.ofFields(wrong);
      const { province = shipment.province_code, area: _, area_id: __, ...fields } = input;
      const now = {
        ...{ governorate: shipment.province_code, address: shipment.address },
        areaId: shipment.area?.id ?? null,
      };
      const areas = await knownAreas(tx);
      const place = await areaAfter(tx, member, now, input, areas);
      return {
        event: null,
        shipment: {
          ...shipment,
          ...fields,
          ...{ province: GOVERNORATES[province], province_code: province },
          ...(place && (await this.#price(tx, member, row.storeId, place.areaId, areas))),
          pending_approval: isHighValue({ cod_amount, declared_value }),
        },
      };
    });
  }

  cancel(member: Member, number: string): Promise<ApiShipment> {
    return this.#change(member, number, async (_tx, row) => {
      assertNew(row);
      const shipment = { ...row.shipment, status: "cancelled", status_text: "ملغاة" } as const;
      return { event: null, shipment };
    });
  }

  answerWays(member: Member, number: string): Promise<ApiAnswerWays> {
    return this.#db.asMember(member, async (tx) => testWays(await find(tx, member, number)));
  }

  /** بقواعد الحقيقية. وما يقرره الموظف يبقى منتظراً، فلا موظف وراء شحنة تجريبية */
  async answer(member: Member, number: string, answer: ApiAnswerInput): Promise<ApiAnswered> {
    let result: ApiAnswered["result"] = "done";
    const shipment = await this.#change(member, number, async (_tx, row) => {
      const told = answerTest(row, answer);
      ({ result } = told);
      return told;
    });
    return { result, shipment };
  }

  /** الخطوة التالية في حياتها. وأولها يعني أن مدير الفرع وافق على العالية القيمة */
  move(member: Member, number: string, step: TestStepName): Promise<ApiShipment> {
    return this.#change(member, number, async (_tx, { shipment }) => {
      const state = testStateAfter(shipment, step);
      if (!state) throw new ApiProblem(409, "not_its_turn", "step");
      const { failure_reason } = state;
      return {
        event: TEST_STEP_EVENTS[step],
        shipment: {
          ...{ ...shipment, ...state, status_text: testStateText(state), pending_approval: false },
          // موعدها مضى حين خرجت ثانية
          postponed_to: null,
          failure_text: failure_reason && FAILURE_REASONS[failure_reason],
        },
      };
    });
  }

  labels(member: Member, numbers: readonly string[]): Promise<Label[]> {
    return this.#db.asMember(member, async (tx) => {
      const rows = await tx
        .select()
        .from(testShipments)
        .where(and(inArray(testShipments.number, [...numbers]), mine(member)))
        .orderBy(asc(testShipments.id));
      if (rows.length < numbers.length) throw new ApiProblem(404, "not_found");
      return rows.map(testLabel);
    });
  }

  /** ما يعطيه الفرع للمتاجر يسري على التجربة أيضاً، فيرى المبرمج ما سيصله */
  async #reader(member: Member, inTx?: Tx): Promise<TestReader> {
    const read = async (tx: Tx) =>
      (await elevated(tx, () => rulesIn(tx, [member.branchId])))(member.branchId);
    const rules = await (inTx ? read(inTx) : this.#db.asMember(member, read));
    return { member, links: this.#links, rules };
  }

  async #once(member: Member, input: Omit<ApiOrderInput, "parcels">, parcels: readonly Parcel[]) {
    const insert = () =>
      this.#db.asMember(member, (tx) => this.#insert(tx, member, input, parcels));
    try {
      return await insert();
    } catch (error) {
      if (!fromUniqueViolation(error)?.fields?.reference) throw error;
      // وصل الطلب نفسه مرتين معاً، والأولى محفوظة الآن
      return insert();
    }
  }

  async #insert(
    tx: Tx,
    member: Member,
    input: Omit<ApiOrderInput, "parcels">,
    parcels: readonly Parcel[],
  ): Promise<{ isNew: boolean; rows: TestRow[]; warnings: ApiWarningCode[] }> {
    const { reference, province, allow_open = false } = input;
    const storeId = await testStoreFor(tx, member, input.store_id);
    const { merchantId } = member;
    const before = await orderRows(tx, { merchantId, storeId, reference });
    if (before.length > 0) return { isNew: false, rows: before, warnings: ["already_exists"] };

    const areas = await knownAreas(tx);
    const { areaId } = await areaFor(tx, member, input, areas);
    const price = await this.#price(tx, member, storeId, areaId, areas);
    const at = new Date().toISOString();
    const numbers = parcels.map(newNumber);
    const amounts = parcels.map(({ cod_amount }) => cod_amount);
    const bearer = amounts.indexOf(Math.max(...amounts));
    const values = parcels.map(({ cod_amount, declared_value, pieces, description }, i) => ({
      ...{ merchantId, storeId, reference, number: numbers[i] ?? newNumber() },
      shipment: {
        ...{ reference, store_id: storeId, allow_open, notes: input.notes },
        ...{ name: input.name, phone: input.phone, phone2: input.phone2, address: input.address },
        ...{ province: GOVERNORATES[province], province_code: province, area: price.area },
        ...{ cod_amount, declared_value, pieces, description },
        fee: i === bearer ? price.fee : price.fee && 0,
        order:
          parcels.length > 1
            ? { number: numbers[0] ?? "", parcel: i + 1, parcels: parcels.length }
            : null,
        ...({ status: "new", status_text: "جاهزة للاستلام" } as const),
        ...{ is_returning: false, needs: null },
        ...{ failure_reason: null, failure_text: null, postponed_to: null },
        ...{ created_at: at, status_changed_at: at },
        pending_approval: isHighValue({ cod_amount, declared_value }),
      },
      timeline: [{ at, text: "أُنشئت" }],
    }));
    const rows = await tx.insert(testShipments).values(values).returning();
    const warnings: ApiWarningCode[] = [];
    if (areaId === null) warnings.push("area_unknown");
    const cod = amounts.reduce((sum, amount) => sum + amount, 0);
    if (price.fee !== null && cod > 0 && cod < price.fee) warnings.push("below_fee");
    return { isNew: true, rows, warnings };
  }

  async #price(
    tx: Tx,
    member: Member,
    storeId: number | null,
    areaId: number | null,
    areas: readonly KnownArea[],
  ): Promise<Price> {
    const area = areas.find(({ id }) => id === areaId);
    if (!area) return { area: null, fee: null };
    // المتجر الجديد يعمل بأسعار حسابه في فرعه نفسه
    const priced = { storeId: isTestStore(storeId) ? null : storeId, areaId: area.id };
    const { fee } = await this.#writer.quoteIn(tx, member, priced);
    return { area: { id: area.id, name: area.name }, fee };
  }

  /** كل تغيير في حالها سطر في خطواتها، وما يخص طلبها كله يصل إلى بقية طروده */
  #change(
    member: Member,
    number: string,
    changed: (tx: Tx, row: TestRow) => Promise<Change>,
  ): Promise<ApiShipment> {
    return this.#db.asMember(member, async (tx) => {
      const rows = await lockOrder(tx, await find(tx, member, number));
      const row = onlyRow(rows.filter((one) => one.number === number));
      const { shipment: wanted, event } = await changed(tx, row);
      const { shipment, others } = settled(row, wanted, rows);
      const at = new Date().toISOString();
      const isMoved = shipment.status_text !== row.shipment.status_text;
      const after = onlyRow(
        await tx
          .update(testShipments)
          .set({
            shipment: isMoved ? { ...shipment, status_changed_at: at } : shipment,
            timeline: isMoved
              ? [...row.timeline, { at, text: shipment.status_text }]
              : row.timeline,
          })
          .where(eq(testShipments.id, row.id))
          .returning(),
      );
      const reader = await this.#reader(member, tx);
      if (event) await tellTest(tx, after, reader, event);
      for (const one of await saveOthers(tx, others)) {
        if (event === "shipment.updated") await tellTest(tx, one, reader, event);
      }
      return viewTestRow(after, reader);
    });
  }
}

const newNumber = () =>
  `TEST-${newToken()
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 10)
    .toUpperCase()}`;

const isHighValue = ({ cod_amount: codAmount, declared_value: declaredValue }: Amounts) =>
  valueToApprove({ codAmount, declaredValue, wholeAmount: null }, INITIAL_WORK_RULES) !== null;

async function find(tx: Tx, member: Member, number: string): Promise<TestRow> {
  const [row] = await tx
    .select()
    .from(testShipments)
    .where(and(eq(testShipments.number, number), mine(member)));
  if (!row) throw new ApiProblem(404, "not_found");
  return row;
}

function assertNew({ shipment }: TestRow): void {
  if (shipment.status !== "new") throw new ApiProblem(409, "already_picked_up");
}

export const deleteOldTests = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - TEST_DAYS * 86_400_000);
    await tx.delete(testShipments).where(lt(testShipments.createdAt, before));
    await tx.delete(testStores).where(lt(testStores.createdAt, before));
  });

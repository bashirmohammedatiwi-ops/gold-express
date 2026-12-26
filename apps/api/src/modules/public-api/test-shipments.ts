/**
 * شحنات المفتاح التجريبي: جدول وحدها، فلا تدخل مخزناً ولا حساباً ولا إحصاء.
 * تُفحص وتُسعّر كالحقيقية، ثم يحركها المبرمج بنفسه خطوة خطوة.
 */
import {
  type ApiEventShipment,
  type ApiShipment,
  type ApiShipmentEdit,
  type ApiShipmentInput,
  type ApiShipmentPage,
  type ApiWarningCode,
  apiAmountsProblem,
  FAILURE_REASONS,
  GOVERNORATES,
  INITIAL_WORK_RULES,
  memberCan,
  TEST_STEP_EVENTS,
  type TestStepName,
  testStateAfter,
  testStateText,
  valueToApprove,
} from "@dahab/shared";
import { and, asc, eq, inArray, lt, type SQL } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { testShipments } from "../../db/schema/index.ts";
import { newToken } from "../../lib/crypto.ts";
import { fromUniqueViolation } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore } from "../../lib/scope.ts";
import { type OpenArea, openAreas } from "../areas/open-areas.ts";
import type { Label } from "../labels/label-data.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { tellMerchant } from "../webhooks/tell.ts";
import { areaAfter, areaFor, storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import { type Links, warningsOf } from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";

type TestRow = typeof testShipments.$inferSelect;
type Saved = TestRow["shipment"];
type Amounts = Pick<Saved, "cod_amount" | "declared_value">;
type Price = Pick<Saved, "area" | "fee">;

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
    try {
      return await this.#db.asMember(member, (tx) => this.#insert(tx, member, input));
    } catch (error) {
      if (!fromUniqueViolation(error)?.fields?.reference) throw error;
      // وصل الطلب نفسه مرتين معاً، والأولى محفوظة الآن
      return this.#db.asMember(member, (tx) => this.#insert(tx, member, input));
    }
  }

  get(member: Member, number: string): Promise<ApiShipmentPage> {
    return this.#db.asMember(member, async (tx) => {
      const row = await find(tx, member, number);
      return { ...this.#view(member, row), timeline: row.timeline };
    });
  }

  search(member: Member, reference: string): Promise<ApiShipment[]> {
    return this.#db.asMember(member, async (tx) => {
      const rows = await tx
        .select()
        .from(testShipments)
        .where(and(eq(testShipments.reference, reference), mine(member)));
      return rows.map((row) => this.#view(member, row));
    });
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
      const areas = await openAreas(tx);
      const place = await areaAfter(tx, member, now, input, areas);
      return {
        ...shipment,
        ...fields,
        ...{ province: GOVERNORATES[province], province_code: province },
        ...(place && (await this.#price(tx, member, row.storeId, place.areaId, areas))),
        pending_approval: isHighValue({ cod_amount, declared_value }),
      };
    });
  }

  cancel(member: Member, number: string): Promise<ApiShipment> {
    return this.#change(member, number, async (_tx, row) => {
      assertNew(row);
      return { ...row.shipment, status: "cancelled", status_text: "ملغاة" };
    });
  }

  /** الخطوة التالية في حياتها. وأولها يعني أن مدير الفرع وافق على العالية القيمة */
  move(member: Member, number: string, step: TestStepName): Promise<ApiShipment> {
    return this.#change(member, number, async (tx, { reference, storeId, shipment }) => {
      const state = testStateAfter(shipment, step);
      if (!state) throw new ApiProblem(409, "not_its_turn", "step");
      const { failure_reason } = state;
      const after = {
        ...{ ...shipment, ...state, status_text: testStateText(state), pending_approval: false },
        failure_text: failure_reason && FAILURE_REASONS[failure_reason],
      };
      const told = { merchantId: member.merchantId, storeId, mode: "test" } as const;
      await tellMerchant(tx, told, TEST_STEP_EVENTS[step], {
        ...{ number, reference, store_id: storeId, part_of: null, cod_amount: after.cod_amount },
        ...{ ...state, status_text: after.status_text, failure_text: after.failure_text },
        postponed_to: null,
      } satisfies ApiEventShipment);
      return after;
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

  async #insert(tx: Tx, member: Member, input: ApiShipmentInput) {
    const { store_id, area: _, area_id: __, province, allow_open = false, ...fields } = input;
    const storeId = await storeFor(tx, member, store_id);
    const [before] = await tx
      .select()
      .from(testShipments)
      .where(
        and(
          eq(testShipments.reference, input.reference),
          sameStore(testShipments.storeId, storeId),
          mine(member),
        ),
      );
    if (before) return { isNew: false, shipment: this.#view(member, before, ["already_exists"]) };

    const areas = await openAreas(tx);
    const { areaId } = await areaFor(tx, member, input, areas);
    const price = await this.#price(tx, member, storeId, areaId, areas);
    const at = new Date().toISOString();
    const row = onlyRow(
      await tx
        .insert(testShipments)
        .values({
          ...{ merchantId: member.merchantId, storeId, reference: input.reference },
          number: `TEST-${newToken()
            .replace(/[^a-z0-9]/gi, "")
            .slice(0, 10)
            .toUpperCase()}`,
          shipment: {
            ...{ ...fields, ...price, store_id: storeId, allow_open },
            ...{ province: GOVERNORATES[province], province_code: province },
            ...{ status: "new", status_text: "جاهزة للاستلام", is_returning: false, needs: null },
            ...{ failure_reason: null, failure_text: null, postponed_to: null },
            ...{ created_at: at, status_changed_at: at, pending_approval: isHighValue(input) },
          },
          timeline: [{ at, text: "أُنشئت" }],
        })
        .returning(),
    );
    const warnings: ApiWarningCode[] = [];
    if (areaId === null) warnings.push("area_unknown");
    if (price.fee !== null && input.cod_amount > 0 && input.cod_amount < price.fee) {
      warnings.push("below_fee");
    }
    return { isNew: true, shipment: this.#view(member, row, warnings) };
  }

  async #price(
    tx: Tx,
    member: Member,
    storeId: number | null,
    areaId: number | null,
    areas: readonly OpenArea[],
  ): Promise<Price> {
    const area = areas.find(({ id }) => id === areaId);
    if (!area) return { area: null, fee: null };
    const { fee } = await this.#writer.quoteIn(tx, member, { storeId, areaId: area.id });
    return { area: { id: area.id, name: area.name }, fee };
  }

  /** كل تغيير في حالها سطر في خطواتها */
  #change(
    member: Member,
    number: string,
    changed: (tx: Tx, row: TestRow) => Promise<Saved>,
  ): Promise<ApiShipment> {
    return this.#db.asMember(member, async (tx) => {
      const row = await find(tx, member, number);
      const shipment = await changed(tx, row);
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
      return this.#view(member, after);
    });
  }

  #view(
    member: Member,
    { number, shipment }: TestRow,
    warnings: readonly ApiWarningCode[] = [],
  ): ApiShipment {
    return {
      ...{ ...shipment, number, warnings: warningsOf(warnings) },
      fee: memberCan(member, "fee.read") ? shipment.fee : null,
      tracking_url: `${this.#links.tracking}${number}`,
      label_url: `${this.#links.api}/v1/shipments/${number}/label`,
    };
  }
}

const testLabel = ({ number, shipment }: TestRow): Label => ({
  ...{ number, merchantName: "شحنة تجريبية، لا تُسلَّم", destinationCode: "تجربة" },
  ...{ reference: shipment.reference, recipientName: shipment.name, phone: shipment.phone },
  ...{ governorate: shipment.province, areaName: shipment.area?.name ?? null },
  ...{ address: shipment.address, codAmount: shipment.cod_amount, pieces: shipment.pieces },
  ...{ allowOpen: shipment.allow_open, notes: shipment.notes, trackingToken: number },
});

const isHighValue = ({ cod_amount: codAmount, declared_value: declaredValue }: Amounts) =>
  valueToApprove({ codAmount, declaredValue, wholeAmount: null }, INITIAL_WORK_RULES) !== null;

const mine = ({ merchantId, allStores, storeIds }: Member): SQL | undefined =>
  and(
    eq(testShipments.merchantId, merchantId),
    allStores ? undefined : inArray(testShipments.storeId, [...storeIds]),
  );

async function find(tx: Tx, member: Member, number: string): Promise<TestRow> {
  const [row] = await tx
    .select()
    .from(testShipments)
    .where(and(eq(testShipments.number, number), mine(member)))
    .for("update");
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
  });

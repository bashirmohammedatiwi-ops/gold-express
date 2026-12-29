/** ما يُحسب قبل إضافة شحنة المفتاح الحقيقي، وما يتغير منها عند تعديلها */
import {
  type ApiShipmentEdit,
  type ApiShipmentInput,
  type ApiWarningCode,
  apiAmountsProblem,
} from "@dahab/shared";
import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { knownAreas } from "../areas/open-areas.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { areaAfter } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";

/** أقل من هذا لا يكفي لمعرفة معتاده */
const ENOUGH_TO_COMPARE = 20;
/** تُحسب قبل الإضافة، فلا تدخل الشحنة في معتاد صاحبها */
export async function warningsBefore(
  tx: Tx,
  { merchantId }: Member,
  phone: string,
  parcels: readonly Pick<ApiShipmentInput, "cod_amount" | "declared_value">[],
): Promise<ApiWarningCode[]> {
  const warnings: ApiWarningCode[] = [];
  const unvalued = parcels.filter(({ declared_value: value }) => value === null);
  if (unvalued.length > 0) {
    const { rows } = await tx.execute<{ usual: string | null }>(sql`
      select case when count(*) >= ${ENOUGH_TO_COMPARE} then avg(cod_amount) end as usual
      from (select cod_amount from shipments
        where merchant_id = ${merchantId} and cod_amount > 0 order by id desc limit 100) latest`);
    const { usual } = onlyRow(rows);
    const isHigh = ({ cod_amount: cod }: { cod_amount: number }) => cod > 2 * Number(usual);
    if (usual !== null && unvalued.some(isHigh)) warnings.push("declared_value_advised");
  }
  const twins = await tx.$count(
    shipments,
    and(
      or(eq(shipments.recipientPhone, phone), eq(shipments.recipientPhone2, phone)),
      eq(shipments.merchantId, merchantId),
      inArray(
        shipments.codAmount,
        parcels.map(({ cod_amount: cod }) => cod),
      ),
      gt(shipments.createdAt, sql`now() - interval '1 day'`),
    ),
  );
  if (twins > 0) warnings.push("possible_duplicate");
  return warnings;
}

/** ما أُرسل وحده، بعد فحصه مع ما بقي من الشحنة */
export async function editedFields(
  tx: Tx,
  member: Member,
  row: ShipmentRow,
  input: ApiShipmentEdit,
) {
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

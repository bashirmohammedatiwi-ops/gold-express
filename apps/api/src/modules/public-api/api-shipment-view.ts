/** الشحنة كما يقرؤها نظام التاجر */
import {
  API_WARNINGS,
  type ApiShipment,
  type ApiWarningCode,
  FAILURE_REASONS,
  GOVERNORATES,
  memberCan,
} from "@dahab/shared";
import { and, desc, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { waitingApproval } from "../handovers/high-value.ts";
import { summaryFor, toOwnSummary } from "../merchant-shipments/own-shipment-view.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { ApiProblem } from "./api-problem.ts";

/** عناوين ما في الجواب من روابط */
export interface Links {
  tracking: string;
  api: string;
}

export const warningsOf = (codes: readonly ApiWarningCode[]) =>
  codes.map((code) => ({
    code,
    message: API_WARNINGS[code].ar,
    message_en: API_WARNINGS[code].en,
  }));

export interface FoundShipment {
  row: ShipmentRow;
  shipment: ApiShipment;
}

export async function findApiShipments(
  tx: Tx,
  member: Member,
  where: SQL | undefined,
  links: Links,
  warnings: readonly ApiWarningCode[] = [],
  limit = MOST,
): Promise<FoundShipment[]> {
  const rows = await tx
    .select(summaryFor(member))
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(and(where, shipmentsOfMember(member)))
    .orderBy(desc(shipments.id))
    .limit(limit);
  const waiting = await waitingApproval(
    tx,
    rows.map(({ row }) => row),
  );
  return rows.map((found) => ({
    row: found.row,
    shipment: {
      ...toApiShipment(member, found, links),
      pending_approval: waiting.has(found.row.id),
      warnings: warningsOf(warnings),
    },
  }));
}
/** البحث برقم الطلب يعيد شحنة لكل متجر على الأكثر */
const MOST = 50;

export async function findApiShipment(
  ...args: Parameters<typeof findApiShipments>
): Promise<FoundShipment> {
  const [found] = await findApiShipments(...args);
  if (!found) throw new ApiProblem(404, "not_found");
  return found;
}

function toApiShipment(
  member: Member,
  found: Parameters<typeof toOwnSummary>[1],
  links: Links,
): Omit<ApiShipment, "pending_approval" | "warnings"> {
  const { row, areaName } = found;
  const summary = toOwnSummary(member, found);
  const failure = row.attemptFailedAt && row.failureReason;
  return {
    number: row.number,
    reference: row.reference,
    store_id: row.storeId,
    status: row.status,
    status_text: summary.title,
    is_returning: row.direction === "return" || row.returnDecidedAt !== null,
    needs: summary.need,
    name: row.recipientName,
    phone: row.recipientPhone,
    phone2: row.recipientPhone2,
    province: GOVERNORATES[row.governorate],
    province_code: row.governorate,
    area: row.areaId && areaName ? { id: row.areaId, name: areaName } : null,
    address: row.address,
    cod_amount: row.codAmount,
    declared_value: row.declaredValue,
    fee: memberCan(member, "fee.read") ? row.fee : null,
    pieces: row.pieces,
    description: row.description,
    notes: row.notes,
    allow_open: row.allowOpen,
    failure_reason: failure,
    failure_text: failure && FAILURE_REASONS[failure],
    postponed_to: row.postponedTo,
    tracking_url: `${links.tracking}${row.trackingToken}`,
    label_url: `${links.api}/v1/shipments/${row.number}/label`,
    created_at: row.createdAt.toISOString(),
    status_changed_at: row.statusChangedAt.toISOString(),
  };
}

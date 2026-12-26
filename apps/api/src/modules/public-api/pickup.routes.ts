/** نظام التاجر يطلب مندوباً، ويعرف متى يأتي */

import { randomUUID } from "node:crypto";
import {
  type ApiPickup,
  type ApiPickupPlaces,
  apiPickupBody,
  apiPickupPlacesSchema,
  apiPickupSchema,
  PICKUP_MISSES,
  type Pickup,
  type PickupStatus,
} from "@dahab/shared";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { openPickupsOf, pickupPlaces } from "../handovers/pickup-places.ts";
import type { PickupsService } from "../handovers/pickups.service.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";

const STATUS_TEXTS: Record<PickupStatus, string> = {
  waiting: "وصل الطلب، ونحدد له مندوباً",
  assigned: "حُدد له مندوب",
  on_way: "المندوب في الطريق",
  done: "استلمنا الشحنات",
  cancelled: "أُلغي",
};
const toApiPickup = ({ id, storeId, day, part, status, isLate, missed }: Pickup): ApiPickup => ({
  ...{ id, store_id: storeId, day, part, status },
  status_text: STATUS_TEXTS[status],
  is_late: isLate,
  missed_text: missed && PICKUP_MISSES[missed],
});

export function pickupRoutes(v1: App, liveOnly: ApiGuard, db: Db, pickups: PickupsService): void {
  v1.get(
    "/pickups",
    {
      onRequest: liveOnly("shipments.handover"),
      schema: { response: { 200: apiPickupPlacesSchema } },
    },
    async (request) => readPlaces(db, keyOf(request).member),
  );
  v1.post(
    "/pickups",
    {
      onRequest: liveOnly("shipments.handover"),
      schema: { body: apiPickupBody, response: { 200: apiPickupSchema, 201: apiPickupSchema } },
    },
    async (request, reply) => {
      const { member } = keyOf(request);
      const { isNew, pickup } = await ask(db, pickups, member, request.body, metaOf(request));
      return reply.status(isNew ? 201 : 200).send(toApiPickup(pickup));
    },
  );
}

const readPlaces = (db: Db, member: Member): Promise<ApiPickupPlaces> =>
  db.asMember(member, async (tx) => {
    const open = await openPickupsOf(tx, member);
    const places = await pickupPlaces(tx, member, open);
    return {
      items: places.map(({ storeId, ready, times }) => {
        const pickup = open.find((one) => one.storeId === storeId);
        return {
          ...{ store_id: storeId, ready, times },
          pickup: pickup ? toApiPickup(pickup) : null,
        };
      }),
    };
  });

/** لكل مكان طلب مفتوح واحد. من يطلب ثانية قبل أن يتم الأول يعود إليه الأول */
async function ask(
  db: Db,
  pickups: PickupsService,
  member: Member,
  { store_id, time, note }: z.output<typeof apiPickupBody>,
  meta: RequestMeta,
): Promise<{ isNew: boolean; pickup: Pickup }> {
  if (!member.isMerchantActive) throw new ApiProblem(403, "merchant_stopped");
  const storeId = await db.asMember(member, (tx) => storeFor(tx, member, store_id));
  const openHere = async () => {
    const open = await db.asMember(member, (tx) => openPickupsOf(tx, member));
    return open.find((one) => one.storeId === storeId);
  };
  const before = await openHere();
  if (before) return { isNew: false, pickup: before };
  let isNew = true;
  try {
    const { day, part } = time ?? (await pickups.nearestTime(member, storeId));
    await pickups.askOwn(member, { requestId: randomUUID(), storeId, day, part, note }, meta);
  } catch (error) {
    if (!(error instanceof AppError && error.code === "already_asked")) throw error;
    isNew = false;
  }
  const pickup = await openHere();
  if (!pickup) throw new ApiProblem(404, "not_found");
  return { isNew, pickup };
}

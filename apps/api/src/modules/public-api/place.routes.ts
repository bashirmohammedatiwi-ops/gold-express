/** أين نوصل وبكم، قبل إنشاء الشحنة */
import {
  apiAreasSchema,
  apiFeesQuery,
  apiFeesSchema,
  apiQuoteBody,
  apiQuoteSchema,
  GOVERNORATES,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { App } from "../../http/module.ts";
import { knownAreas, type OpenArea, openAreas } from "../areas/open-areas.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { areaFor, storeFor } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import { feesOf } from "./fee-table.ts";

const toApiArea = ({ id, name, governorate }: OpenArea) => ({
  ...{ id, name },
  province: GOVERNORATES[governorate],
  province_code: governorate,
});

export function placeRoutes(v1: App, guard: ApiGuard, db: Db, writer: OwnShipmentsWriter): void {
  v1.get(
    "/areas",
    { onRequest: guard("shipments.read"), schema: { response: { 200: apiAreasSchema } } },
    async (request) => {
      const areas = await db.asMember(keyOf(request).member, openAreas);
      return { items: areas.map(toApiArea) };
    },
  );
  v1.get(
    "/fees",
    {
      onRequest: guard("fee.read"),
      schema: { querystring: apiFeesQuery, response: { 200: apiFeesSchema } },
    },
    async (request) => {
      const { member } = keyOf(request);
      const fees = await db.asMember(member, async (tx) =>
        feesOf(tx, member, await storeFor(tx, member, request.query.store_id)),
      );
      return { items: fees.map(({ fee, ...area }) => ({ ...toApiArea(area), fee })) };
    },
  );
  v1.post(
    "/quotes",
    {
      onRequest: guard("fee.read"),
      schema: { body: apiQuoteBody, response: { 200: apiQuoteSchema } },
    },
    async (request) => {
      const { member } = keyOf(request);
      const { store_id, ...place } = request.body;
      const { storeId, area } = await db.asMember(member, async (tx) => {
        const areas = await knownAreas(tx);
        const { areaId } = await areaFor(tx, member, { ...place, address: "" }, areas);
        const area = areas.find(({ id }) => id === areaId);
        if (!area) throw new ApiProblem(422, "unknown_area", "area");
        return { storeId: await storeFor(tx, member, store_id), area };
      });
      const { fee } = await writer.quote(member, { storeId, areaId: area.id });
      return { fee, area: toApiArea(area) };
    },
  );
}

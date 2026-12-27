/** طلب التغيير من تطبيق التاجر. كل جواب هو الشحنة كما صارت */
import {
  idText,
  numberParam,
  ownChangeBody,
  ownerCodeSchema,
  ownShipmentSchema,
} from "@dahab/shared";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { App, ModuleContext } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { viewOwnShipment } from "../merchant-shipments/own-shipment-view.ts";
import type { OwnChangesService } from "./own-changes.service.ts";

export function ownChangeRoutes(
  app: App,
  { db, config }: Pick<ModuleContext, "db" | "config">,
  changes: OwnChangesService,
): void {
  const onRequest = allowMember("changes.request");
  const now = (member: Member, number: string) =>
    db.asMember(member, (tx) => viewOwnShipment(tx, member, number, trackingBase(config)));

  app.post(
    "/api/merchant-app/shipments/:number/changes",
    {
      onRequest,
      schema: { params: numberParam, body: ownChangeBody, response: { 200: ownShipmentSchema } },
    },
    async (request) => {
      const member = memberOf(request);
      const { number } = request.params;
      await changes.ask(member, number, request.body, metaOf(request));
      return now(member, number);
    },
  );
  app.post(
    "/api/merchant-app/shipments/:number/change-code",
    { onRequest, schema: { params: numberParam, response: { 200: ownerCodeSchema } } },
    async (request) => changes.sendCode(memberOf(request), request.params.number, metaOf(request)),
  );
  app.post(
    "/api/merchant-app/shipments/:number/changes/:id/withdraw",
    {
      onRequest,
      schema: { params: numberParam.extend({ id: idText }), response: { 200: ownShipmentSchema } },
    },
    async (request) => {
      const member = memberOf(request);
      await changes.withdraw(member, request.params, metaOf(request));
      return now(member, request.params.number);
    },
  );
}

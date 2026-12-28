/** إثبات التسليم: من هاتف المندوب، ومن شاشة من يساعده بالهاتف */
import {
  codeSentSchema,
  codeToBody,
  courierPhotoParam,
  courierPhotoQuery,
  deliveryCodeBody,
  numberParam,
  PHOTO_LIMITS,
  photoSchema,
  proofSchema,
  stopProofSchema,
  substituteCodeSchema,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { createMessages } from "../../lib/messages.ts";
import { Signs } from "../../lib/signs.ts";
import { DeliveryCodesService } from "./delivery-codes.service.ts";
import { viewProof } from "./proof-view.ts";
import { ShipmentPhotosService } from "./shipment-photos.service.ts";

export const deliveryProofModule: Module = {
  name: "delivery-proof",
  register(app, { db, config, photos }) {
    const codes = new DeliveryCodesService(
      db,
      createMessages(config, new Signs(db)),
      config.SECRETS_KEYS[0],
    );
    courierRoutes(app, codes, new ShipmentPhotosService(db, photos));
    helperRoutes(app, db, codes);
  },
};

function courierRoutes(app: App, codes: DeliveryCodesService, photos: ShipmentPhotosService): void {
  const onRequest = allow("shipments.carry");
  app.post(
    "/api/courier-app/stops/:number/code",
    {
      onRequest,
      schema: { params: numberParam, body: codeToBody, response: { 200: codeSentSchema } },
    },
    async (request) => codes.send(actorOf(request), "courier", request.params.number, request.body),
  );
  app.post(
    "/api/courier-app/stops/:number/code/check",
    {
      onRequest,
      schema: { params: numberParam, body: deliveryCodeBody, response: { 200: stopProofSchema } },
    },
    async (request) =>
      codes.check(actorOf(request), "courier", request.params.number, request.body.code),
  );
  app.post(
    "/api/courier-app/stops/:number/code/help",
    { onRequest, schema: { params: numberParam, response: { 200: ok } } },
    async (request) => {
      await codes.askHelp(actorOf(request), request.params.number);
      return done;
    },
  );
  app.put(
    "/api/courier-app/photos/:id",
    {
      onRequest,
      bodyLimit: PHOTO_LIMITS.bytes,
      schema: {
        params: courierPhotoParam,
        querystring: courierPhotoQuery,
        response: { 200: photoSchema },
      },
    },
    async (request) => {
      if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة");
      return photos.receive(actorOf(request), {
        ...{ id: request.params.id, ...request.query, bytes: request.body },
      });
    },
  );
}

function helperRoutes(app: App, db: Db, codes: DeliveryCodesService): void {
  const onRequest = allow("shipments.follow_up");
  app.get(
    "/api/shipments/:number/proof",
    {
      onRequest: allow("shipments.read"),
      schema: { params: numberParam, response: { 200: proofSchema } },
    },
    async (request) => {
      const actor = actorOf(request);
      return db.asActor(actor, (tx) => viewProof(tx, actor, request.params.number));
    },
  );
  app.post(
    "/api/shipments/:number/proof/code",
    {
      onRequest,
      schema: { params: numberParam, body: codeToBody, response: { 200: codeSentSchema } },
    },
    async (request) => codes.send(actorOf(request), "helper", request.params.number, request.body),
  );
  app.post(
    "/api/shipments/:number/proof/substitute",
    { onRequest, schema: { params: numberParam, response: { 200: substituteCodeSchema } } },
    async (request) => codes.substitute(actorOf(request), request.params.number, metaOf(request)),
  );
  app.post(
    "/api/shipments/:number/proof/check",
    {
      onRequest,
      schema: { params: numberParam, body: deliveryCodeBody, response: { 200: stopProofSchema } },
    },
    async (request) =>
      codes.check(actorOf(request), "helper", request.params.number, request.body.code),
  );
}

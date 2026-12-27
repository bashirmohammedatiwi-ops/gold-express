/** هاتف جديد لمندوب: يسأل عنه مديره، ويقرر وهو أمامه */
import {
  deviceDecisionBody,
  deviceRequestSchema,
  deviceRequestsQuery,
  ownDeviceSchema,
  uuidParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, atStage, authOf, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { CourierDevices } from "./courier-devices.service.ts";

export const courierDevicesModule: Module = {
  name: "courier-devices",
  register(app, { db }) {
    const devices = new CourierDevices(db);

    app.get(
      "/api/auth/device",
      {
        onRequest: atStage("device", "device_refused"),
        schema: { response: { 200: ownDeviceSchema } },
      },
      async (request) => devices.own(authOf(request)),
    );
    app.get(
      "/api/device-requests",
      {
        onRequest: allow("users.write"),
        schema: {
          querystring: deviceRequestsQuery,
          response: { 200: z.array(deviceRequestSchema) },
        },
      },
      async (request) => devices.waiting(actorOf(request), request.query),
    );
    app.post(
      "/api/device-requests/:id/decision",
      {
        onRequest: allow("users.write"),
        schema: { params: uuidParam, body: deviceDecisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await devices.decide(actorOf(request), params.id, body.approve, metaOf(request));
        return done;
      },
    );
  },
};

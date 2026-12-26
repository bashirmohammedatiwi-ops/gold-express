/**
 * واجهة الربط /v1 لأنظمة التجار. الدخول بمفتاح في ترويسة Authorization، لا بكوكي.
 * الأسماء بالإنجليزية وبشرطة سفلية، والأخطاء برموز ثابتة: انظر api-errors.ts
 */
import type { App, Module } from "../../http/module.ts";
import { trackingBase } from "../labels/label-file.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { createApiGuard } from "./api-guard.ts";
import { learnAreaName } from "./api-place.ts";
import { ApiProblem, bodyOf, sendProblem } from "./api-problem.ts";
import { eventRoutes } from "./event.routes.ts";
import { LiveShipments } from "./live-shipments.ts";
import { placeRoutes } from "./place.routes.ts";
import { deleteOldRequests, logRequest } from "./request-log.ts";
import { shipmentRoutes } from "./shipment.routes.ts";
import { testRoutes } from "./test.routes.ts";
import { deleteOldTests, TestShipments } from "./test-shipments.ts";

const HOUR = 3_600_000;

export const publicApiModule: Module = {
  name: "public-api",
  register(app, { db, config, events, background }) {
    events.onShipment(learnAreaName);
    background.add({ name: "api_log", everyMs: HOUR, run: () => deleteOldRequests(db) });
    background.add({ name: "api_tests", everyMs: HOUR, run: () => deleteOldTests(db) });
    app.decorateRequest("keyAuth", null);
    app.decorateRequest("apiCode", null);
    app.decorateRequest("apiNote", null);

    const writer = new OwnShipmentsWriter(db, events);
    const links = { tracking: trackingBase(config), api: config.API_ORIGIN ?? config.WEB_ORIGIN };
    const guard = createApiGuard(db);
    const live = new LiveShipments(db, writer, links);
    const tests = new TestShipments(db, writer, links);
    const shipmentsOf = ({ mode }: KeyAuth) => (mode === "live" ? live : tests);
    app.register(
      async (v1: App) => {
        v1.setErrorHandler(sendProblem);
        v1.setNotFoundHandler((_request, reply) =>
          reply.status(404).send(bodyOf(new ApiProblem(404, "not_found"))),
        );
        v1.addHook("onResponse", (request, reply) =>
          logRequest(db, request, reply).catch((error) =>
            app.log.error(error, "api request not logged"),
          ),
        );
        shipmentRoutes(v1, guard, { db, config, shipmentsOf });
        testRoutes(v1, guard, tests);
        eventRoutes(v1, guard, db);
        placeRoutes(v1, guard, db, writer);
      },
      { prefix: "/v1" },
    );
  },
};

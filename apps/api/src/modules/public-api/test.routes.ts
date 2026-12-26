/** ما للمفتاح التجريبي وحده: يحرك شحنته كأننا عملنا عليها */
import { apiShipmentSchema, apiTestStepBody } from "@dahab/shared";
import { z } from "zod";
import type { App } from "../../http/module.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { ApiProblem } from "./api-problem.ts";
import type { TestShipments } from "./test-shipments.ts";

export function testRoutes(v1: App, guard: ApiGuard, tests: TestShipments): void {
  v1.post(
    "/test/shipments/:number/move",
    {
      onRequest: guard("shipments.create"),
      schema: {
        params: z.object({ number: z.string() }),
        body: apiTestStepBody,
        response: { 200: apiShipmentSchema },
      },
    },
    async (request) => {
      const { mode, member } = keyOf(request);
      if (mode !== "test") throw new ApiProblem(403, "test_key_only");
      return tests.move(member, request.params.number, request.body.step);
    },
  );
}

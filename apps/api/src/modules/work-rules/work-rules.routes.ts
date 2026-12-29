/** أرقام عمل الفروع وعطلها */
import {
  courierRatesBody,
  holidayBody,
  idParam,
  weekendBody,
  workRuleBody,
  workRulesBody,
  workRulesQuery,
  workRulesSchema,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { workRulesExports } from "./work-rules.exports.ts";
import { WorkRulesService } from "./work-rules.service.ts";

export const workRulesModule: Module = {
  name: "work-rules",
  register(app, { db, exporter }) {
    const rules = new WorkRulesService(db);
    workRulesExports(app, exporter, rules);

    app.get(
      "/api/work-rules",
      {
        onRequest: allow("branches.read"),
        schema: { querystring: workRulesQuery, response: { 200: workRulesSchema } },
      },
      async (request) => rules.get(actorOf(request), request.query.branchId ?? null),
    );
    app.put(
      "/api/work-rules",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: workRulesBody, response: { 200: ok } },
      },
      async (request) => {
        await rules.set(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.patch(
      "/api/work-rules",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: workRuleBody, response: { 200: ok } },
      },
      async (request) => {
        await rules.setOne(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.put(
      "/api/work-rules/days-off",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: weekendBody, response: { 200: ok } },
      },
      async (request) => {
        await rules.setWeekend(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.put(
      "/api/work-rules/courier-rates",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: courierRatesBody, response: { 200: ok } },
      },
      async (request) => {
        await rules.setCourierRates(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/holidays",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: holidayBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await rules.addHoliday(actorOf(request), request.body, metaOf(request))),
    );
    app.delete(
      "/api/holidays/:id",
      {
        onRequest: allow("work_rules.write"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await rules.removeHoliday(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
  },
};

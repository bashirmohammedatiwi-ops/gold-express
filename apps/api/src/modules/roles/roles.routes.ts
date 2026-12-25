/** الأدوار وصلاحياتها */
import { roleBody, roleKeySchema, roleSchema, SYSTEM_PERMISSION } from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { roleExports } from "./roles.exports.ts";
import { RolesService } from "./roles.service.ts";

export const rolesModule: Module = {
  name: "roles",
  register(app, { db, exporter }) {
    const roles = new RolesService(db);
    roleExports(app, exporter, roles);

    app.get(
      "/api/roles",
      { onRequest: allow("dashboard.use"), schema: { response: { 200: z.array(roleSchema) } } },
      async (request) => roles.list(actorOf(request)),
    );
    app.post(
      "/api/roles",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { body: roleBody, response: { 201: roleSchema } },
      },
      async (request, reply) =>
        reply.status(201).send(await roles.create(actorOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/roles/:key",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: {
          params: z.object({ key: roleKeySchema }),
          body: roleBody,
          response: { 200: roleSchema },
        },
      },
      async (request) =>
        roles.update(actorOf(request), request.params.key, request.body, metaOf(request)),
    );
  },
};

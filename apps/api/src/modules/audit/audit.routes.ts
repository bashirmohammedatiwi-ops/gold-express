/** سجل التغييرات */
import { auditListQuery, auditListSchema } from "@dahab/shared";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { auditExports } from "./audit.exports.ts";
import { AuditService } from "./audit.service.ts";

export const auditModule: Module = {
  name: "audit",
  register(app, { db, exporter }) {
    const audit = new AuditService(db);
    auditExports(app, exporter, audit);

    app.get(
      "/api/audit",
      {
        onRequest: allow("audit.read"),
        schema: { querystring: auditListQuery, response: { 200: auditListSchema } },
      },
      async (request) => audit.list(actorOf(request), request.query),
    );
  },
};

/** الراجع في الفرع */
import {
  returnCountsQuery,
  returnCountsSchema,
  returnGroupSchema,
  returnGroupsQuery,
  returnListQuery,
  returnListSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { returnExports } from "./returns.exports.ts";
import { RETURN_READERS, ReturnsService } from "./returns.service.ts";

export const returnsModule: Module = {
  name: "returns",
  register(app, { db, exporter }) {
    const returns = new ReturnsService(db);
    returnExports(app, exporter, returns);
    const read = allow(...RETURN_READERS);
    app.get(
      "/api/returns",
      {
        onRequest: read,
        schema: { querystring: returnListQuery, response: { 200: returnListSchema } },
      },
      async (request) => returns.list(actorOf(request), request.query),
    );
    app.get(
      "/api/return-counts",
      {
        onRequest: read,
        schema: {
          querystring: returnCountsQuery,
          response: { 200: returnCountsSchema },
        },
      },
      async (request) =>
        returns.counts(actorOf(request), request.query.branchId, request.query.size),
    );
    app.get(
      "/api/return-groups",
      {
        onRequest: read,
        schema: {
          querystring: returnGroupsQuery,
          response: { 200: z.array(returnGroupSchema) },
        },
      },
      async (request) => returns.groups(actorOf(request), request.query),
    );
  },
};

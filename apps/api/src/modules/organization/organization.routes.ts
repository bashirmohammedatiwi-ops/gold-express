/** الأقاليم والفروع والمحطات */
import {
  branchClosingSchema,
  branchNameSchema,
  branchNeedsSchema,
  branchOpenBody,
  branchOpenedSchema,
  branchSchema,
  branchUpdateBody,
  closingItemsQuery,
  closingItemsSchema,
  idParam,
  regionCreateBody,
  regionSchema,
  regionUpdateBody,
  stationCreateBody,
  stationSchema,
  stationUpdateBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { BranchClosingService } from "./branch-closing.ts";
import { branchNeeds } from "./branch-needs.ts";
import { BranchesService } from "./branches.service.ts";
import { openBranch } from "./open-branch.ts";
import { organizationExports } from "./organization.exports.ts";
import { RegionsService } from "./regions.service.ts";
import { StationsService } from "./stations.service.ts";

export const organizationModule: Module = {
  name: "organization",
  register(app, { db, exporter }) {
    const regions = new RegionsService(db);
    const branches = new BranchesService(db);
    const stations = new StationsService(db);
    const closing = new BranchClosingService(db);
    organizationExports(app, exporter, { regions, stations, branches, closing });

    app.get(
      "/api/regions",
      { onRequest: allow("branches.read"), schema: { response: { 200: z.array(regionSchema) } } },
      async (request) => regions.list(actorOf(request)),
    );
    app.post(
      "/api/regions",
      {
        onRequest: allow("branches.write"),
        schema: { body: regionCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await regions.create(actorOf(request), request.body.name, metaOf(request))),
    );
    app.patch(
      "/api/regions/:id",
      {
        onRequest: allow("branches.write"),
        schema: { params: idParam, body: regionUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await regions.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/branches",
      { onRequest: allow("branches.read"), schema: { response: { 200: z.array(branchSchema) } } },
      async (request) => branches.list(actorOf(request)),
    );
    app.get(
      "/api/branch-names",
      {
        // جملة البحث في رأس كل شاشة تعرف الفروع بأسمائها
        onRequest: allow("shipments.read", "shipments.store"),
        schema: { response: { 200: z.array(branchNameSchema) } },
      },
      async (request) => branches.names(actorOf(request)),
    );
    app.post(
      "/api/branches",
      {
        onRequest: allow("branches.write"),
        schema: { body: branchOpenBody, response: { 201: branchOpenedSchema } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await openBranch(db, actorOf(request), request.body, metaOf(request))),
    );
    app.get(
      "/api/branches/:id/needs",
      {
        onRequest: allow("branches.read"),
        schema: { params: idParam, response: { 200: branchNeedsSchema } },
      },
      async (request) => branchNeeds(db, actorOf(request), request.params.id),
    );
    app.patch(
      "/api/branches/:id",
      {
        onRequest: allow("branches.write"),
        schema: { params: idParam, body: branchUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await branches.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/branches/:id/closing",
      {
        onRequest: allow("branches.write"),
        schema: { params: idParam, response: { 200: branchClosingSchema } },
      },
      async (request) => closing.read(actorOf(request), request.params.id),
    );
    app.get(
      "/api/branches/:id/closing-items",
      {
        onRequest: allow("branches.write"),
        schema: {
          params: idParam,
          querystring: closingItemsQuery,
          response: { 200: closingItemsSchema },
        },
      },
      async (request) => closing.items(actorOf(request), request.params.id, request.query),
    );
    app.get(
      "/api/stations",
      { onRequest: allow("branches.read"), schema: { response: { 200: z.array(stationSchema) } } },
      async (request) => stations.list(actorOf(request)),
    );
    app.post(
      "/api/stations",
      {
        onRequest: allow("stations.write"),
        schema: { body: stationCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await stations.create(actorOf(request), request.body, metaOf(request))),
    );
    app.patch(
      "/api/stations/:id",
      {
        onRequest: allow("stations.write"),
        schema: { params: idParam, body: stationUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await stations.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
  },
};

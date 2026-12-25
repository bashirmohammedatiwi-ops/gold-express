/** الفريق: الموظفون وأدوارهم */
import {
  userCreateBody,
  userListQuery,
  userListSchema,
  userSchema,
  userUpdateBody,
  userWithPasswordSchema,
  uuidParam,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { userExports } from "./users.exports.ts";
import { UsersService } from "./users.service.ts";

export const usersModule: Module = {
  name: "users",
  register(app, { db, exporter }) {
    const users = new UsersService(db);
    userExports(app, exporter, users);

    app.get(
      "/api/users",
      {
        onRequest: allow("users.read"),
        schema: { querystring: userListQuery, response: { 200: userListSchema } },
      },
      async (request) => users.list(actorOf(request), request.query),
    );
    app.post(
      "/api/users",
      {
        onRequest: allow("users.write"),
        schema: { body: userCreateBody, response: { 201: userWithPasswordSchema } },
      },
      async (request, reply) =>
        reply.status(201).send(await users.create(actorOf(request), request.body, metaOf(request))),
    );
    app.patch(
      "/api/users/:id",
      {
        onRequest: allow("users.write"),
        schema: { params: uuidParam, body: userUpdateBody, response: { 200: userSchema } },
      },
      async (request) =>
        users.update(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    app.post(
      "/api/users/:id/reset-password",
      {
        onRequest: allow("users.write"),
        schema: { params: uuidParam, response: { 200: userWithPasswordSchema } },
      },
      async (request) => users.resetPassword(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/users/:id/reset-mfa",
      {
        onRequest: allow("users.write"),
        schema: { params: uuidParam, response: { 200: userSchema } },
      },
      async (request) => users.resetMfa(actorOf(request), request.params.id, metaOf(request)),
    );
  },
};

/** صندوق التنبيهات في تطبيقي التاجر والمندوب: المسارات نفسها، وكل واحد يرى ما له */
import {
  noticeListQuery,
  noticeListSchema,
  noticeReadBody,
  pushDeviceBody,
  unreadSchema,
} from "@dahab/shared";
import type { FastifyRequest, onRequestAsyncHookHandler } from "fastify";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, authOf } from "../../http/guards.ts";
import { memberAuthOf, memberOf, memberSignedIn } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { createPush } from "../../lib/push.ts";
import { tellTheDay } from "./day-notice.ts";
import { NoticesService, type Reader } from "./notices.service.ts";
import { forgetDevice, keepDevice, type OnSession, sendNotices } from "./push.ts";

const SECOND = 1000;

interface Side {
  path: string;
  onRequest: onRequestAsyncHookHandler | onRequestAsyncHookHandler[];
  readerOf: (request: FastifyRequest) => Reader;
  sessionOf: (request: FastifyRequest) => OnSession;
}
const SIDES: readonly Side[] = [
  {
    path: "/api/merchant-app",
    onRequest: memberSignedIn,
    readerOf: (request) => ({ member: memberOf(request) }),
    sessionOf: (request) => ({ memberSessionId: memberAuthOf(request).sessionId }),
  },
  {
    path: "/api/courier-app",
    onRequest: allow("shipments.carry"),
    readerOf: (request) => ({ actor: actorOf(request) }),
    sessionOf: (request) => ({ sessionId: authOf(request).sessionId }),
  },
];

export const noticesModule: Module = {
  name: "notices",
  register(app, { db, config, background }) {
    const notices = new NoticesService(db);
    for (const side of SIDES) sideRoutes(app, db, notices, side);
    background.add({ name: "day_notice", everyMs: 900 * SECOND, run: () => tellTheDay(db) });
    const push = createPush(config);
    if (push) {
      background.add({ name: "push", everyMs: 5 * SECOND, run: () => sendNotices(db, push) });
    }
  },
};

function sideRoutes(
  app: App,
  db: Db,
  notices: NoticesService,
  { path, onRequest, readerOf, sessionOf }: Side,
): void {
  app.get(
    `${path}/notices`,
    {
      onRequest,
      schema: { querystring: noticeListQuery, response: { 200: noticeListSchema } },
    },
    async (request) => notices.list(readerOf(request), request.query.cursor),
  );
  // للعدد على الجرس. خفيف، فيُسأل كلما فُتح التطبيق
  app.get(
    `${path}/notices/unread`,
    { onRequest, schema: { response: { 200: unreadSchema } } },
    async (request) => ({ unread: await notices.unread(readerOf(request)) }),
  );
  app.post(
    `${path}/notices/read`,
    { onRequest, schema: { body: noticeReadBody, response: { 200: unreadSchema } } },
    async (request) => ({ unread: await notices.read(readerOf(request), request.body) }),
  );
  app.put(
    `${path}/push-device`,
    { onRequest, schema: { body: pushDeviceBody, response: { 200: ok } } },
    async (request) => {
      await keepDevice(db, sessionOf(request), request.body);
      return done;
    },
  );
  app.delete(
    `${path}/push-device`,
    { onRequest, schema: { response: { 200: ok } } },
    async (request) => {
      await forgetDevice(db, sessionOf(request));
      return done;
    },
  );
}

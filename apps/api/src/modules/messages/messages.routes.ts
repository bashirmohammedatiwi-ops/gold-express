/** مركز الرسائل: إعلانات التجار، ونصوص رسائل الزبائن، وسجلها. يعمل والرسائل مطفأة، فيُضبط ويُحسب قبلها */
import {
  announcementBody,
  announcementListQuery,
  announcementListSchema,
  audienceBody,
  audienceSchema,
  decisionBody,
  idParam,
  messageRetryBody,
  messageStopBody,
  messageStopsQuery,
  messageStopsSchema,
  messagesStateSchema,
  messageTemplateBody,
  messageTemplateParam,
  messageTemplatesSchema,
  ownMessagesBody,
  ownMessagesSchema,
  phoneMessageListQuery,
  phoneMessageListSchema,
  retriedSchema,
  waitingAnnouncementsSchema,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, created, done, type Module, ok } from "../../http/module.ts";
import { AnnouncementsService } from "./announcements.service.ts";
import { MessageLogService } from "./log.service.ts";
import { messageExports } from "./messages.exports.ts";
import { StopsService } from "./stops.service.ts";
import { TemplatesService } from "./templates.service.ts";

const manages = allow("messages.manage");
/** من يرد على زبون يسأل: هل أخبرتموني؟ */
const reads = allow("messages.manage", "tickets.work", "audit.read");

export const messagesModule: Module = {
  name: "messages",
  register(app, { db, config, exporter }) {
    const announcements = new AnnouncementsService(db, config);
    const templates = new TemplatesService(db);
    const log = new MessageLogService(db, config);
    const stops = new StopsService(db, config);
    messageExports(app, exporter, { announcements, templates, log, stops });
    announcementRoutes(app, announcements);
    templateRoutes(app, templates);
    logRoutes(app, log);
    stopRoutes(app, stops);
    ownerRoutes(app, stops);
  },
};

function announcementRoutes(app: App, announcements: AnnouncementsService): void {
  app.get(
    "/api/announcements",
    {
      onRequest: manages,
      schema: { querystring: announcementListQuery, response: { 200: announcementListSchema } },
    },
    async (request) => announcements.list(actorOf(request), request.query.cursor),
  );
  app.get(
    "/api/announcements/waiting",
    { onRequest: manages, schema: { response: { 200: waitingAnnouncementsSchema } } },
    async (request) => announcements.waiting(actorOf(request)),
  );
  app.post(
    "/api/announcements/reach",
    { onRequest: manages, schema: { body: audienceBody, response: { 200: audienceSchema } } },
    async (request) => announcements.reach(actorOf(request), request.body),
  );
  app.post(
    "/api/announcements",
    { onRequest: manages, schema: { body: announcementBody, response: { 200: created } } },
    async (request) => ({
      id: await announcements.prepare(actorOf(request), request.body, metaOf(request)),
    }),
  );
  app.post(
    "/api/announcements/:id/decision",
    {
      onRequest: manages,
      schema: { params: idParam, body: decisionBody, response: { 200: ok } },
    },
    async (request) => {
      const { params, body } = request;
      await announcements.decide(actorOf(request), params.id, body, metaOf(request));
      return done;
    },
  );
}

function templateRoutes(app: App, templates: TemplatesService): void {
  app.get(
    "/api/messages/templates",
    { onRequest: manages, schema: { response: { 200: messageTemplatesSchema } } },
    async (request) => templates.list(actorOf(request)),
  );
  app.put(
    "/api/messages/templates/:moment",
    {
      onRequest: manages,
      schema: { params: messageTemplateParam, body: messageTemplateBody, response: { 200: ok } },
    },
    async (request) => {
      const { params, body } = request;
      await templates.save(actorOf(request), params.moment, body, metaOf(request));
      return done;
    },
  );
}

function logRoutes(app: App, log: MessageLogService): void {
  app.get(
    "/api/messages/state",
    { onRequest: reads, schema: { response: { 200: messagesStateSchema } } },
    async (request) => log.state(actorOf(request)),
  );
  app.get(
    "/api/messages",
    {
      onRequest: reads,
      schema: { querystring: phoneMessageListQuery, response: { 200: phoneMessageListSchema } },
    },
    async (request) => log.list(actorOf(request), request.query),
  );
  app.post(
    "/api/messages/retry",
    { onRequest: manages, schema: { body: messageRetryBody, response: { 200: retriedSchema } } },
    async (request) => ({
      count: await log.retry(actorOf(request), request.body.id, metaOf(request)),
    }),
  );
}

function stopRoutes(app: App, stops: StopsService): void {
  app.get(
    "/api/messages/stops",
    {
      onRequest: reads,
      schema: { querystring: messageStopsQuery, response: { 200: messageStopsSchema } },
    },
    async (request) => stops.list(actorOf(request), request.query.phone),
  );
  app.post(
    "/api/messages/stops",
    {
      onRequest: allow("messages.manage", "tickets.work"),
      schema: { body: messageStopBody, response: { 200: ok } },
    },
    async (request) => {
      const { phone, stop } = request.body;
      await stops.set(actorOf(request), phone, stop, metaOf(request));
      return done;
    },
  );
}

/** هاتف صاحب الحساب نفسه، من تطبيقه أو بوابته */
function ownerRoutes(app: App, stops: StopsService): void {
  const onRequest = allowMember("account.own");
  const response = { 200: ownMessagesSchema };
  app.get(
    "/api/merchant-app/phone-messages",
    { onRequest, schema: { response } },
    async (request) => stops.own(memberOf(request)),
  );
  app.put(
    "/api/merchant-app/phone-messages",
    { onRequest, schema: { body: ownMessagesBody, response } },
    async (request) => stops.setOwn(memberOf(request), request.body.stop),
  );
}

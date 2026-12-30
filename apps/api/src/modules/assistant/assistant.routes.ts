/** المساعد الذكي: محادثة التاجر، وقراءة التذاكر. يبدأ مطفأ، وكل ما يفعله له طريق عادي بدونه */
import {
  assistantChatSchema,
  assistantConfirmBody,
  assistantMessageBody,
  idParam,
  ownTicketCardSchema,
  readingVerdictBody,
  ticketReadingResponse,
  uuidParam,
} from "@dahab/shared";
import type { Config } from "../../config.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { ChangeWriter } from "../changes/change-writer.ts";
import { OwnChangesService } from "../changes/own-changes.service.ts";
import { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import { OwnShipmentsReader } from "../merchant-shipments/own-shipments.reader.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { ticketReader, ticketReadHeaders } from "../tickets/ticket-read.ts";
import { TicketStepsService } from "../tickets/ticket-steps.service.ts";
import { AssistantChangesService } from "./assistant-changes.ts";
import { AssistantChatService, forgetOldChats } from "./chat.service.ts";
import { EmployeeDesk } from "./employee-desk.ts";
import type { LanguageModel } from "./model/language-model.ts";
import { languageModelFor } from "./model/model-for.ts";
import { ReadingsService } from "./readings.service.ts";
import { TicketReader } from "./ticket-reader.ts";

const NAME = "assistant";
const BASE = "/api/merchant-app/assistant";
const SECOND = 1000;
const HOUR = 3_600_000;
/** من له شيء يسأل عنه: شحنة أو مشكلة أو مال. ما يراه من كل ذلك بصلاحيته */
const talks = allowMember("changes.request", "tickets.open", "money.use");

/** الاختبار يعطيه نموذجاً يكتب ما يقوله */
export const assistantWith = (modelFor: (config: Config) => LanguageModel | null): Module => ({
  name: NAME,
  optional: {
    label: "المساعد الذكي",
    about: "يفهم طلب التاجر بكلامه ويجهز التغيير ليؤكده، ويلخص التذاكر للموظف.",
    before:
      "حساب مدفوع عند مزود الذكاء، ورأي المحامي في معالجة البيانات خارج العراق، ونجاح فحص الـ450 حالة.",
  },
  register(app, { db, config, events, background }) {
    const model = modelFor(config);
    const onError = (error: unknown) => app.log.error(error, "assistant failed");
    const writer = new ChangeWriter(events, new OperationsService(db, events));
    const chat = new AssistantChatService(db, {
      ...{ model, onError },
      shipments: new OwnShipmentsReader(db, trackingBase(config)),
      money: new OwnMoneyService(db),
      desk: new EmployeeDesk(db),
    });
    const changes = new AssistantChangesService(
      db,
      new OwnChangesService(db, writer, phoneCodesFor(app, db, config)),
    );
    const reader = new TicketReader(db, { model, onError, module: NAME });
    background.add({ name: "ticket_readings", everyMs: 5 * SECOND, run: () => reader.run() });
    background.add({ name: "old_chats", everyMs: HOUR, run: () => forgetOldChats(db) });
    chatRoutes(app, chat, changes);
    readingRoutes(app, new ReadingsService(db, new TicketStepsService(db)));
  },
});
export const assistantModule: Module = assistantWith(languageModelFor);

function chatRoutes(app: App, chat: AssistantChatService, changes: AssistantChangesService): void {
  app.get(
    BASE,
    { onRequest: talks, schema: { response: { 200: assistantChatSchema } } },
    async (request) => chat.get(memberOf(request)),
  );
  app.post(
    `${BASE}/messages`,
    {
      onRequest: talks,
      schema: { body: assistantMessageBody, response: { 200: assistantChatSchema } },
    },
    async (request) => chat.send(memberOf(request), request.body),
  );
  app.post(
    `${BASE}/changes/:id/confirm`,
    {
      onRequest: allowMember("changes.request"),
      schema: { params: uuidParam, body: assistantConfirmBody, response: { 200: ok } },
    },
    async (request) => {
      const { id } = request.params;
      await changes.confirm(memberOf(request), id, request.body, metaOf(request));
      return done;
    },
  );
  app.post(
    `${BASE}/changes/:id/drop`,
    { onRequest: talks, schema: { params: uuidParam, response: { 200: ok } } },
    async (request) => {
      await changes.drop(memberOf(request), request.params.id);
      return done;
    },
  );
}

function readingRoutes(app: App, readings: ReadingsService): void {
  app.get(
    `${BASE}/tickets/:id`,
    {
      onRequest: allowMember("tickets.open", "money.use"),
      schema: { params: idParam, response: { 200: ownTicketCardSchema } },
    },
    async (request) => ({ change: await readings.cardFor(memberOf(request), request.params.id) }),
  );
  app.get(
    "/api/tickets/:id/reading",
    {
      onRequest: allow("tickets.work"),
      schema: {
        headers: ticketReadHeaders,
        params: idParam,
        response: { 200: ticketReadingResponse },
      },
    },
    async (request, reply) => ({
      reading: await readings.get(ticketReader(request, reply), request.params.id),
    }),
  );
  app.post(
    "/api/tickets/:id/reading",
    {
      onRequest: allow("tickets.work"),
      schema: { params: idParam, body: readingVerdictBody, response: { 200: ok } },
    },
    async (request) => {
      await readings.judge(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
}

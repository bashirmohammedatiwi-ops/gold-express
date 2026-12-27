/** إعدادات المساعد ومراجعته. تعمل وهو مطفأ، فيُضبط حده قبل تشغيله */
import {
  assistantReviewBody,
  assistantReviewsSchema,
  assistantSettingsBody,
  assistantSettingsSchema,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { AssistantCareService } from "./care.service.ts";
import { languageModelFor } from "./model/model-for.ts";

export const assistantCareModule: Module = {
  name: "assistant-care",
  register(app, { db, config }) {
    const care = new AssistantCareService(db, languageModelFor(config));

    app.get(
      "/api/assistant/settings",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { response: { 200: assistantSettingsSchema } },
      },
      async (request) => care.settings(actorOf(request)),
    );
    app.put(
      "/api/assistant/settings",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { body: assistantSettingsBody, response: { 200: ok } },
      },
      async (request) => {
        await care.set(actorOf(request), request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/assistant/reviews",
      { onRequest: allow("tickets.work"), schema: { response: { 200: assistantReviewsSchema } } },
      async (request) => care.reviews(actorOf(request)),
    );
    app.post(
      "/api/assistant/reviews",
      {
        onRequest: allow("tickets.work"),
        schema: { body: assistantReviewBody, response: { 200: ok } },
      },
      async (request) => {
        await care.review(actorOf(request), request.body);
        return done;
      },
    );
  },
};

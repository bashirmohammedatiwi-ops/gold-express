/** رسائل نسخة التدريب، يقرأها من لم يدخل بعد لأن رمز دخوله فيها. لا وجود لهذا القسم في النظام الحقيقي */
import { trainingMessageSchema } from "@dahab/shared";
import { z } from "zod";
import type { Module } from "../../http/module.ts";
import { trainingInbox } from "../../lib/training-inbox.ts";

export const trainingModule: Module = {
  name: "training",
  register(app, { config }) {
    if (!config.TRAINING) return;
    app.get(
      "/api/training/messages",
      { schema: { response: { 200: z.array(trainingMessageSchema).readonly() } } },
      async () => trainingInbox.read(),
    );
  },
};

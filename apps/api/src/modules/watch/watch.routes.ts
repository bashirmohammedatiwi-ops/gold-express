/** عنوان واحد لخدمة المراقبة: 200 يعني كل شيء بخير، و503 معه ما يحتاج إنساناً */
import { z } from "zod";
import type { Module } from "../../http/module.ts";
import { ALARMS, alarmsNow } from "./alarms.ts";

const alarms = z.object({ alarms: z.array(z.enum(ALARMS)) });

export const watchModule: Module = {
  name: "watch",
  register(app, { db, config }) {
    // مفتوح بلا دخول، فلا يقول إلا الرمز.
    app.get(
      "/api/health/alarms",
      {
        config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
        schema: { response: { 200: alarms, 503: alarms } },
      },
      async (_request, reply) => {
        const found = await alarmsNow(db, config);
        return reply.status(found.length === 0 ? 200 : 503).send({ alarms: found });
      },
    );
  },
};

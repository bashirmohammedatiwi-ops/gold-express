/** تشغيل الأقسام الاختيارية وإطفاؤها */
import {
  moduleParam,
  moduleSwitchBody,
  optionalModuleSchema,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { ModuleSwitchesService } from "./module-switches.service.ts";

export const moduleSwitchesModule: Module = {
  name: "module-switches",
  register(app, { db, optionalModules }) {
    const switches = new ModuleSwitchesService(db, optionalModules);

    app.get(
      "/api/modules",
      {
        onRequest: allow("dashboard.use"),
        schema: { response: { 200: z.array(optionalModuleSchema) } },
      },
      async (request) => switches.list(actorOf(request)),
    );
    app.put(
      "/api/modules/:name/switch",
      {
        onRequest: allow(SYSTEM_PERMISSION),
        schema: { params: moduleParam, body: moduleSwitchBody, response: { 200: ok } },
      },
      async (request) => {
        await switches.set(actorOf(request), request.params.name, request.body, metaOf(request));
        return done;
      },
    );
  },
};

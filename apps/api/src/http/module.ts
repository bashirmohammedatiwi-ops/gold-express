/** ما يعرّفه كل قسم من النظام، وما يُعطى له */
import Fastify, { type FastifyRequest } from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import type { CarrierExporter } from "../exports/carrier-exporter.ts";
import type { Exporter } from "../exports/exporter.ts";
import type { MemberExporter } from "../exports/member-exporter.ts";
import type { Renderer } from "../exports/renderer.ts";
import type { Background } from "../lib/background.ts";
import { notFound } from "../lib/errors.ts";
import { Events } from "../lib/events.ts";
import type { FileStore } from "../lib/file-store.ts";
import { isModuleOnAt, isModuleOnFor } from "../lib/switches.ts";
import type { SessionsService } from "../modules/auth/sessions.service.ts";
import { actorOf } from "./guards.ts";
import { hideTokens } from "./hide-tokens.ts";
import { memberOf } from "./member-guard.ts";

export function createServer(config: Config) {
  const app = Fastify({
    trustProxy: config.TRUST_PROXY || false,
    bodyLimit: 256 * 1024,
    logger:
      config.NODE_ENV === "test"
        ? false
        : {
            redact: ["req.headers.cookie", "req.headers.authorization"],
            serializers: {
              req: ({ method, url, ip }) => ({ method, url: hideTokens(url), remoteAddress: ip }),
            },
          },
  }).withTypeProvider<ZodTypeProvider>();
  // ملف جدول كما هو. الحد العام صغير، ومسار الرفع وحده يقبل حجمه
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer" },
    (_request, body, done) => done(null, body),
  );
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  return app;
}
export type App = ReturnType<typeof createServer>;

interface Services {
  db: Db;
  config: Config;
  sessions: SessionsService;
  /** تنزيل Excel وPDF. كل قسم يعرض بيانات يعرّف ملفاته به */
  exporter: Exporter;
  /** مثله لتطبيق التاجر */
  memberExporter: MemberExporter;
  /** ولبوابة شركات التوصيل */
  carrierExporter: CarrierExporter;
  /** لملف لا يخص بيانات أحد، كنموذج فارغ */
  renderer: Pick<Renderer, "render">;
  /** ملفات التنزيل، وتُحذف بعد أيام */
  files: FileStore;
  /** الصور أدلة تبقى أشهراً، فمجلدها غير مجلد التنزيل ويدخل في النسخ الاحتياطي */
  photos: FileStore;
  /** ما يعمل وحده كل مدة */
  background: Pick<Background, "add">;
}
export interface ModuleContext extends Services {
  /** لإصدار الأحداث والاستماع إليها */
  events: Pick<Events, "onShipment" | "shipment" | "onMember" | "member">;
  /** الأقسام الاختيارية المسجلة في هذا السيرفر */
  optionalModules: readonly ({ name: string } & Optional)[];
}

/** ما تقرؤه الإدارة قبل أن تشغّل القسم */
interface Optional {
  label: string;
  /** ماذا يضيف، ولمن */
  about: string;
  /** ما يجب أن يتم قبل تشغيله */
  before: string;
}

/** قسم واحد من النظام: ينشئ خدماته ويعرّف مساراته ويستمع لما يهمه */
export interface Module {
  /** ثابت، لأنه يُحفظ في القاعدة مع مفاتيح التشغيل */
  name: string;
  /** إذا وُجد فالقسم اختياري: لا يعمل حتى تشغّله الإدارة للشركة أو لفرع */
  optional?: Optional;
  register: (app: App, context: ModuleContext) => void;
}

/** يسجل الأقسام. القسم الاختياري المطفأ كأنه غير موجود: لا مسار يفتح، ولا حدث يصله */
export async function registerModules(
  app: App,
  modules: readonly Module[],
  services: Services,
): Promise<void> {
  const events = new Events();
  const optionalModules = modules.flatMap(({ name, optional }) =>
    optional ? [{ name, ...optional }] : [],
  );
  const context: ModuleContext = { ...services, events, optionalModules };

  for (const { name, optional, register } of modules) {
    if (!optional) {
      register(app, context);
      continue;
    }
    const isOnFor = (request: FastifyRequest) => {
      if (request.memberAuth || request.keyAuth) {
        const member = request.keyAuth?.member ?? memberOf(request);
        return services.db.asMember(member, (tx) => isModuleOnAt(tx, name, member.branchId));
      }
      const actor = actorOf(request);
      return services.db.asActor(actor, (tx) => isModuleOnFor(tx, name, actor));
    };
    await app.register(async (scoped: App) => {
      scoped.addHook("preHandler", async (request) => {
        if (!(await isOnFor(request))) throw notFound("القسم");
      });
      register(scoped, {
        ...context,
        events: {
          shipment: (tx, happening) => events.shipment(tx, happening),
          // فريق التاجر ليس في فرع واحد، فمن يسمعه يفحص تشغيل قسمه بنفسه
          member: (tx, memberId) => events.member(tx, memberId),
          onMember: (listener) => events.onMember(listener),
          onShipment: (listener) =>
            events.onShipment(async (tx, happening) => {
              const isOn = await isModuleOnAt(tx, name, happening.after.currentBranchId);
              if (isOn) await listener(tx, happening);
            }),
        },
      });
    });
  }
}

export const ok = z.object({ ok: z.literal(true) });
export const done = { ok: true } as const;
export const created = z.object({ id: z.number().int() });

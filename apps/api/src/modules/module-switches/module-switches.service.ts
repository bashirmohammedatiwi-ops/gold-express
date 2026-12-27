/** مفاتيح الأقسام الاختيارية: من يعمل عنده كل قسم */
import type { moduleSwitchBody, OptionalModule } from "@dahab/shared";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { moduleSwitches } from "../../db/schema/index.ts";
import type { ModuleContext } from "../../http/module.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { isModuleOnFor } from "../../lib/switches.ts";
import { branchName } from "../organization/branches.service.ts";

export class ModuleSwitchesService {
  readonly #db: Db;
  readonly #modules: ModuleContext["optionalModules"];

  constructor(db: Db, modules: ModuleContext["optionalModules"]) {
    this.#db = db;
    this.#modules = modules;
  }

  list(actor: Actor): Promise<OptionalModule[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select()
        .from(moduleSwitches)
        .where(
          or(
            isNull(moduleSwitches.branchId),
            inBranches(actor, moduleSwitches.branchId) ?? sql`true`,
          ),
        );
      const result: OptionalModule[] = [];
      for (const { name, label, about, before } of this.#modules) {
        result.push({
          name,
          label,
          about,
          before,
          isOn: await isModuleOnFor(tx, name, actor),
          switches: rows
            .filter((row) => row.module === name)
            .map(({ branchId, enabled }) => ({ branchId, enabled })),
        });
      }
      return result;
    });
  }

  set(
    actor: Actor,
    name: string,
    { branchId, enabled, isReady }: z.output<typeof moduleSwitchBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const module = this.#modules.find((m) => m.name === name);
      if (!module) throw notFound("القسم");
      const branch = branchId === null ? null : await branchName(tx, branchId);
      const [before] = await tx
        .select({ enabled: moduleSwitches.enabled })
        .from(moduleSwitches)
        .where(
          and(
            eq(moduleSwitches.module, name),
            branchId === null
              ? isNull(moduleSwitches.branchId)
              : eq(moduleSwitches.branchId, branchId),
          ),
        );
      if (before?.enabled === enabled) return;
      if (enabled && !isReady) throw invalidField("isReady", "أكد أن كل ما يسبق تشغيله تم");
      await tx
        .insert(moduleSwitches)
        .values({ module: name, branchId, enabled })
        .onConflictDoUpdate({
          target: [moduleSwitches.module, moduleSwitches.branchId],
          set: { enabled, updatedAt: new Date() },
        });
      await writeAudit(tx, meta, {
        actor,
        action: "module.switched",
        entity: { id: name, label: module.label },
        branchId,
        before: before ? { branch, enabled: before.enabled } : null,
        after: { branch, enabled, ...(enabled && { confirmed: module.before }) },
      });
    });
  }
}

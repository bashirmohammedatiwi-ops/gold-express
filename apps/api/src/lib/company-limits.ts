/** حد الشركة على ما تدفعه قبل وصول ماله. قبل تحديده يبقى الباب مغلقاً */
import type { AuditAction, CompanyLimit, CompanyLimitKind } from "@dahab/shared";
import { desc, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../db/client.ts";
import { companyLimits } from "../db/schema/index.ts";
import type { Actor, RequestMeta } from "./actor.ts";
import { writeAudit } from "./audit.ts";
import { invalidField } from "./errors.ts";

interface Rule {
  kind: CompanyLimitKind;
  action: AuditAction;
  /** ما مُنح حتى الآن. others مجموع غير هذا التاجر */
  grantedOf: (tx: Tx, exceptMerchantId?: number) => Promise<number>;
}

/** حد واحد يُقرأ ويُغيَّر ويُفحص، مهما كان ما يحدّه */
export class CompanyLimitRule {
  readonly #rule: Rule;

  constructor(rule: Rule) {
    this.#rule = rule;
  }

  isOpen = async (tx: Tx): Promise<boolean> => (await this.#last(tx)) !== undefined;

  view = async (tx: Tx): Promise<CompanyLimit> => {
    const last = await this.#last(tx);
    return {
      limit: last?.amount ?? null,
      granted: await this.#rule.grantedOf(tx),
      setByName: last?.setByName ?? null,
      setAt: last?.at.toISOString() ?? null,
    };
  };

  /** إنزاله لا يمس ما مُنح، ويمنع منح غيره حتى يتسع */
  async set(tx: Tx, actor: Actor, limit: number, meta: RequestMeta): Promise<CompanyLimit> {
    await this.#lock(tx);
    const before = await this.#last(tx);
    if (before?.amount !== limit) {
      const { kind, action } = this.#rule;
      await elevated(tx, () =>
        tx
          .insert(companyLimits)
          .values({ kind, amount: limit, setBy: actor.id, setByName: actor.fullName }),
      );
      await writeAudit(tx, meta, {
        actor,
        action,
        entity: { id: "company", label: "الشركة كلها" },
        before: { companyLimit: before?.amount ?? null },
        after: { companyLimit: limit },
      });
    }
    return this.view(tx);
  }

  /** منحتان معاً لا تتجاوزان الحد */
  async assertRoom(tx: Tx, merchantId: number, amount: number, field: string): Promise<void> {
    await this.#lock(tx);
    const limit = (await this.#last(tx))?.amount ?? 0;
    const left = limit - (await this.#rule.grantedOf(tx, merchantId));
    if (amount > left) {
      const shown = Math.max(0, left).toLocaleString("en");
      throw invalidField(field, `الباقي من حد الشركة ${shown} د.ع`);
    }
  }

  #lock = (tx: Tx) =>
    tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('company_limit'), hashtext(${this.#rule.kind}))`,
    );

  #last = (tx: Tx) =>
    elevated(tx, async () => {
      const [last] = await tx
        .select()
        .from(companyLimits)
        .where(eq(companyLimits.kind, this.#rule.kind))
        .orderBy(desc(companyLimits.id))
        .limit(1);
      return last;
    });
}

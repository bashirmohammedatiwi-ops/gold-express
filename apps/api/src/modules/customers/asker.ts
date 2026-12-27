/** من يبحث عن زبون: موظف عندنا لتاجر في نطاقه، أو موظف التاجر من تطبيقه */
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { customerLookups, merchants } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { AuditEvent } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import type { SignedMember } from "../../lib/member.ts";
import { merchantsInScope } from "../../lib/scope.ts";

/** واحد منهما فقط له قيمة */
export interface AskedBy {
  actorId: string | null;
  memberId: number | null;
}

export interface Asker {
  by: AskedBy;
  /** حد الشخص واحد، ولو عمل عند عدة تجار */
  personId: string;
  /** اسم التاجر إذا كان له أن يبحث عنه، وإلا فالبحث مرفوض */
  merchantName: (tx: Tx, merchantId: number) => Promise<string>;
  run: <T>(db: Db, work: (tx: Tx) => Promise<T>) => Promise<T>;
  signature: Pick<AuditEvent, "actor" | "member" | "regionId" | "branchId" | "isPrivate">;
}

const noMerchant = () => invalidField("merchantId", "التاجر غير موجود");

export const ourAsker = (actor: Actor): Asker => ({
  by: { actorId: actor.id, memberId: null },
  personId: actor.id,
  merchantName: async (tx, merchantId) => {
    const [merchant] = await tx
      .select({ name: merchants.name })
      .from(merchants)
      .where(and(eq(merchants.id, merchantId), merchantsInScope(actor)));
    if (!merchant) throw noMerchant();
    return merchant.name;
  },
  run: (db, work) => db.asActor(actor, work),
  signature: { actor, regionId: actor.regionId, branchId: actor.branchId },
});

/** ما يُكتب عن بحثه تراه الإدارة وحدها، لا صاحب التاجر في سجل فريقه */
export const memberAsker = (member: SignedMember): Asker => ({
  by: { actorId: null, memberId: member.id },
  personId: member.personId,
  merchantName: async (_tx, merchantId) => {
    if (merchantId !== member.merchantId) throw noMerchant();
    return member.merchantName;
  },
  run: (db, work) => db.asMember(member, work),
  signature: { actor: null, member, isPrivate: true },
});

export const isBy = ({ actorId, memberId }: AskedBy): SQL =>
  actorId === null
    ? sql`${customerLookups.memberId} = ${memberId}`
    : eq(customerLookups.actorId, actorId);

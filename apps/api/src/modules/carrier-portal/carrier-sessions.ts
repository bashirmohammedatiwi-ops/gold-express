/** جلسات بوابة شركات التوصيل وأجهزتها. تُقرأ مع كل طلب، فيسري الإيقاف فوراً */
import { MEMBER_DEVICES } from "@dahab/shared";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierDevices,
  carrierSessions,
  carriers,
  carrierUsers,
  merchants,
} from "../../db/schema/index.ts";
import type { CarrierUser } from "../../lib/carrier-user.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { isModuleOnAt } from "../../lib/switches.ts";
import { DEVICE_DAYS } from "../auth/devices.ts";
import { countRequest } from "../auth/request-rate.ts";

export const CARRIER_SESSION_DAYS = 30;

export type UserRow = typeof carrierUsers.$inferSelect;
/** دخل مرة ولم يُوقف */
export const IS_WORKING = and(
  isNull(carrierUsers.stoppedAt),
  sql`${carrierUsers.joinedAt} is not null`,
);
/** يستطيع أن يدخل: يعمل، أو دعوته لم تنته */
export const MAY_ENTER = and(
  isNull(carrierUsers.stoppedAt),
  or(sql`${carrierUsers.joinedAt} is not null`, gt(carrierUsers.inviteEndsAt, sql`now()`)),
);

export interface CarrierAuth {
  sessionId: string;
  user: CarrierUser;
}

export class CarrierSessions {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** null لمن لا جلسة له، ومن أُوقف، ومن أُطفئ قسم الشركات عن فرعها */
  resolve(token: string): Promise<CarrierAuth | null> {
    return this.#db.asSystem(async (tx) => {
      const [found] = await tx
        .select({
          session: carrierSessions,
          user: carrierUsers,
          carrier: { link: carriers.link, startedAt: carriers.startedAt },
          company: { name: merchants.name, branchId: merchants.branchId },
        })
        .from(carrierSessions)
        .innerJoin(carrierUsers, eq(carrierUsers.id, carrierSessions.userId))
        .innerJoin(carriers, eq(carriers.merchantId, carrierUsers.carrierId))
        .innerJoin(merchants, eq(merchants.id, carrierUsers.carrierId))
        .where(
          and(
            eq(carrierSessions.tokenHash, sha256(token)),
            gt(carrierSessions.expiresAt, sql`now()`),
            IS_WORKING,
          ),
        );
      if (!found) return null;
      const { session, user, carrier, company } = found;
      if (!(await isModuleOnAt(tx, "carriers", company.branchId))) return null;
      await countRequest(tx, user.id);
      if (Date.now() - session.lastSeenAt.getTime() > 60_000) await seen(tx, session.id, user.id);
      return {
        sessionId: session.id,
        user: {
          ...{ id: user.id, fullName: user.fullName, phone: user.phone, job: user.job },
          ...{ carrierId: user.carrierId, carrierName: company.name, branchId: company.branchId },
          ...{ link: carrier.link, hasStarted: carrier.startedAt !== null },
        },
      };
    });
  }

  async logout({ sessionId }: CarrierAuth): Promise<void> {
    await this.#db.asSystem((tx) =>
      tx.delete(carrierSessions).where(eq(carrierSessions.id, sessionId)),
    );
  }
}

async function seen(tx: Tx, sessionId: string, userId: string): Promise<void> {
  const now = new Date();
  await tx
    .update(carrierSessions)
    .set({ lastSeenAt: now })
    .where(eq(carrierSessions.id, sessionId));
  await tx.update(carrierUsers).set({ lastSeenAt: now }).where(eq(carrierUsers.id, userId));
}

export async function knownDevice(
  tx: Tx,
  userId: string,
  token: string | undefined,
): Promise<string | null> {
  if (!token) return null;
  const [device] = await tx
    .update(carrierDevices)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(carrierDevices.userId, userId), eq(carrierDevices.tokenHash, sha256(token))))
    .returning({ id: carrierDevices.id });
  return device?.id ?? null;
}

/** جهاز جديد. إذا زاد عن العدد نُسي أقدمها استعمالاً، وانتهت جلسته معه */
export async function addDevice(tx: Tx, userId: string): Promise<{ id: string; token: string }> {
  const token = newToken();
  const { id } = onlyRow(
    await tx
      .insert(carrierDevices)
      .values({ userId, tokenHash: sha256(token) })
      .returning({ id: carrierDevices.id }),
  );
  const extra = tx
    .select({ id: carrierDevices.id })
    .from(carrierDevices)
    .where(eq(carrierDevices.userId, userId))
    .orderBy(desc(carrierDevices.lastUsedAt), desc(carrierDevices.id))
    .offset(MEMBER_DEVICES);
  await tx.delete(carrierDevices).where(inArray(carrierDevices.id, extra));
  return { id, token };
}

export async function openSession(tx: Tx, userId: string, deviceId: string): Promise<string> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + CARRIER_SESSION_DAYS * 86_400_000);
  await tx
    .insert(carrierSessions)
    .values({ userId, deviceId, tokenHash: sha256(token), expiresAt });
  await tx.update(carrierUsers).set({ lastSeenAt: new Date() }).where(eq(carrierUsers.id, userId));
  return token;
}

/** يخرج من كل مكان، ويُطلب منه الرمز من جديد */
export const forgetDevices = (tx: Tx, userId: string) =>
  tx.delete(carrierDevices).where(eq(carrierDevices.userId, userId));

/** ما انتهى وقته، وأجهزة لم يدخل منها أحد منذ مدة */
export async function deleteOldCarrierSessions(tx: Tx): Promise<void> {
  await tx.delete(carrierSessions).where(lt(carrierSessions.expiresAt, sql`now()`));
  await tx
    .delete(carrierDevices)
    .where(lt(carrierDevices.lastUsedAt, sql`now() - make_interval(days => ${DEVICE_DAYS})`));
}

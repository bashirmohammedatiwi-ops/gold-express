/** من يدخل بوابة الشركة: تدعو الإدارة أول مدير، ثم يضيف هو من يعمل معه ويوقفهم */
import {
  CARRIER_USER_JOBS,
  CARRIER_USERS_MOST,
  type CarrierUserPass,
  type CarrierUsers as CarrierUsersView,
  type CarrierUser as CarrierUserView,
  type carrierUserBody,
  IDLE_DAYS,
  INVITE_HOURS,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { carrierUsers, merchants, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import type { CarrierUser } from "../../lib/carrier-user.ts";
import { hashPassword, temporaryPassword } from "../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { clearLoginAttempts } from "../auth/throttle.ts";
import { carrierOf } from "../carriers/carrier-file.ts";
import { assertOffice, manages } from "../carriers/carrier-rights.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { throttleName } from "./carrier-login.ts";
import { forgetDevices, IS_WORKING, type UserRow } from "./carrier-sessions.ts";

/** موظف الإدارة في شركة بعينها، أو مدير في شركته */
export type By = { actor: Actor; carrierId: number } | CarrierUser;

const inviteEnd = () => new Date(Date.now() + INVITE_HOURS * 3_600_000);
const TEMPORARY_HOURS = 24;
const temporaryEnd = () => new Date(Date.now() + TEMPORARY_HOURS * 3_600_000);

const signedBy = (by: By): Pick<AuditEvent, "actor" | "carrierUser" | "merchantId"> =>
  "actor" in by
    ? { actor: by.actor, merchantId: by.carrierId }
    : { actor: null, carrierUser: by, merchantId: by.carrierId };
const nameOf = (by: By): string => ("actor" in by ? by.actor.fullName : by.fullName);

export class CarrierUsers {
  readonly #db: Db;
  readonly #codes: PhoneCodes;
  readonly #address: string | null;

  constructor(db: Db, codes: PhoneCodes, address: string | null) {
    this.#db = db;
    this.#codes = codes;
    this.#address = address;
  }

  list(by: By): Promise<CarrierUsersView> {
    return this.#as(by, async (tx) => ({
      ...{ codeFrom: this.#codes.from, address: this.#address },
      items: (
        await tx
          .select()
          .from(carrierUsers)
          .where(eq(carrierUsers.carrierId, by.carrierId))
          .orderBy(sql`${carrierUsers.stoppedAt} is not null`, asc(carrierUsers.id))
      ).map(viewOf),
    }));
  }

  /** والرسائل تعمل يختار كلمته برمز يصل هاتفه. وإلا فكلمة مؤقتة يراها من أضافه مرة واحدة */
  async add(
    by: By,
    { fullName, phone, job }: z.output<typeof carrierUserBody>,
    meta: RequestMeta,
  ): Promise<CarrierUserPass> {
    const pass = await this.#newPass();
    return this.#change(by, async (tx, carrierName) => {
      await assertFree(tx, phone);
      await assertRoom(tx, by.carrierId);
      await tx.insert(carrierUsers).values({
        ...{ carrierId: by.carrierId, fullName, phone, job, addedByName: nameOf(by) },
        ...{ inviteEndsAt: inviteEnd(), ...pass.values },
      });
      await clearLoginAttempts(tx, throttleName(phone));
      await log(tx, meta, by, carrierName, "carrier.user_added", {
        ...{ fullName, phone, job: CARRIER_USER_JOBS[job].label },
      });
      return { temporaryPassword: pass.shown };
    });
  }

  /** نسي كلمته، أو انتهت دعوته، أو أُوقف ثم رجع. تنتهي جلساته، ويبدأ من جديد */
  async again(by: By, id: string, meta: RequestMeta): Promise<CarrierUserPass> {
    const pass = await this.#newPass();
    return this.#change(by, async (tx, carrierName) => {
      const user = await this.#other(tx, by, id);
      if (user.stoppedAt) {
        await assertFree(tx, user.phone);
        await assertRoom(tx, by.carrierId);
      }
      await tx
        .update(carrierUsers)
        .set({
          ...{ stoppedAt: null, lastSeenAt: user.joinedAt && new Date() },
          ...{ inviteEndsAt: user.joinedAt ? null : inviteEnd(), ...pass.values },
        })
        .where(eq(carrierUsers.id, id));
      await forgetDevices(tx, id);
      await clearLoginAttempts(tx, throttleName(user.phone));
      const action = pass.shown ? "carrier.user_password_given" : "carrier.user_invited_again";
      await log(tx, meta, by, carrierName, action, { fullName: user.fullName });
      return { temporaryPassword: pass.shown };
    });
  }

  /** فوري: يخرج من كل أجهزته، ولا تنفع دعوته إذا لم يدخل بعد */
  stop(by: By, id: string, meta: RequestMeta): Promise<void> {
    return this.#change(by, async (tx, carrierName) => {
      const user = await this.#other(tx, by, id);
      if (user.stoppedAt) return;
      await tx.update(carrierUsers).set({ stoppedAt: new Date() }).where(eq(carrierUsers.id, id));
      await forgetDevices(tx, id);
      await log(tx, meta, by, carrierName, "carrier.user_stopped", { fullName: user.fullName });
    });
  }

  /** لا يوقف نفسه ولا يغير كلمته من هنا، فلا تبقى شركة بلا مدير */
  async #other(tx: Tx, by: By, id: string): Promise<UserRow> {
    const [user] = await tx
      .select()
      .from(carrierUsers)
      .where(and(eq(carrierUsers.id, id), eq(carrierUsers.carrierId, by.carrierId)))
      .for("update");
    if (!user) throw notFound("المستخدم");
    if ("id" in by && by.id === id) {
      throw new AppError(409, "yourself", "هذا حسابك أنت. يغيره مدير غيرك، أو ذهب اكسبرس");
    }
    return user;
  }

  async #newPass() {
    if (this.#codes.from === "message") return { shown: null, values: {} };
    const shown = temporaryPassword();
    return {
      shown,
      values: { passwordHash: await hashPassword(shown), temporaryUntil: temporaryEnd() },
    };
  }

  #as<T>(by: By, run: (tx: Tx) => Promise<T>): Promise<T> {
    if (!("actor" in by)) return this.#db.asCarrier(by, run);
    assertOffice(manages(by.actor));
    return this.#db.asActor(by.actor, run);
  }

  /** تغييرات الشركة الواحدة بالدور، فلا يتجاوز اثنان العدد معاً */
  #change<T>(by: By, run: (tx: Tx, carrierName: string) => Promise<T>): Promise<T> {
    return this.#as(by, async (tx) => {
      const name = "actor" in by ? (await carrierOf(tx, by.carrierId)).name : by.carrierName;
      return elevated(tx, async () => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext('carrier_users'), ${by.carrierId})`,
        );
        return run(tx, name);
      });
    });
  }
}

/** الرقم لشركة واحدة. ورقم موظف عندنا لا يدخل بوابة شركة تحاسبنا، ولا نقول لها لماذا */
async function assertFree(tx: Tx, phone: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('phone'), hashtext(${phone}))`);
  const isHere = and(eq(carrierUsers.phone, phone), isNull(carrierUsers.stoppedAt));
  if ((await tx.$count(carrierUsers, isHere)) > 0) {
    throw invalidField("phone", "هذا الرقم يدخل البوابة الآن. أوقفه أولاً إذا تغير عمله");
  }
  if ((await tx.$count(users, eq(users.phone, phone))) > 0) {
    throw invalidField("phone", "لا يمكن إضافة هذا الرقم، تواصل معنا");
  }
}

async function assertRoom(tx: Tx, carrierId: number): Promise<void> {
  const isHere = and(eq(carrierUsers.carrierId, carrierId), isNull(carrierUsers.stoppedAt));
  if ((await tx.$count(carrierUsers, isHere)) < CARRIER_USERS_MOST) return;
  throw new AppError(409, "users_full", `أكثر عدد ${CARRIER_USERS_MOST}. أوقف من لم يعد يعمل`);
}

const viewOf = (row: UserRow): CarrierUserView => ({
  ...{ id: row.id, fullName: row.fullName, phone: row.phone, job: row.job },
  state: stateOf(row),
  addedByName: row.addedByName,
  lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
  inviteEndsAt: row.inviteEndsAt?.toISOString() ?? null,
});

function stateOf({ stoppedAt, joinedAt, inviteEndsAt }: UserRow): CarrierUserView["state"] {
  if (stoppedAt) return "stopped";
  if (joinedAt) return "working";
  return inviteEndsAt && inviteEndsAt > new Date() ? "invited" : "expired";
}

const log = (
  tx: Tx,
  meta: RequestMeta,
  by: By,
  carrierName: string,
  action: AuditEvent["action"],
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    ...{ ...signedBy(by), action, after },
    entity: { id: by.carrierId, label: carrierName },
  });

/** من لم يدخل مدة طويلة يتوقف، ويعيده مديره بضغطة */
export function stopIdleCarrierUsers(db: Db): Promise<void> {
  return db.asSystem(async (tx) => {
    const idle = await tx
      .update(carrierUsers)
      .set({ stoppedAt: new Date() })
      .where(
        and(
          IS_WORKING,
          sql`coalesce(${carrierUsers.lastSeenAt}, ${carrierUsers.joinedAt})
            < now() - make_interval(days => ${IDLE_DAYS})`,
        ),
      )
      .returning();
    if (idle.length === 0) return;
    const companies = await tx
      .select({ id: merchants.id, name: merchants.name })
      .from(merchants)
      .where(inArray(merchants.id, [...new Set(idle.map(({ carrierId }) => carrierId))]));
    for (const { id, carrierId, fullName } of idle) {
      await forgetDevices(tx, id);
      await writeAudit(tx, NO_REQUEST, {
        ...{ actor: null, merchantId: carrierId, action: "carrier.user_stopped" },
        entity: {
          id: carrierId,
          label: companies.find((company) => company.id === carrierId)?.name ?? "",
        },
        after: { fullName, reason: `لم يدخل ${IDLE_DAYS} يوماً` },
      });
    }
  });
}

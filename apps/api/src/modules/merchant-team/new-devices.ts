/** الرموز مطفأة: جهاز جديد على حساب صاحبه ينتظر «نعم، أنا» من جهاز دخل منه قبل ذلك */
import { describeDevice, type NewDevice } from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantActivations, merchantDevices, merchantMembers } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Person } from "./app-codes.ts";
import { claimAccounts } from "./joining.ts";
import { logOf } from "./person-log.ts";
import { onDevice, onNewDevice, ownsAccount, type SignedIn } from "./sign-in.ts";

/** من يعرف الكلمة ويجرب كثيراً لا يملأ شاشة صاحبها */
const MOST_WAITING = 3;
/** بعدها لا يُعرف من كان، فيُطلب من جديد */
const WAITS_HOURS = 24;

const isHis = (personId: string) => eq(merchantDevices.personId, personId);
const IS_WAITING = eq(merchantDevices.pending, "waiting");

/** جواب الدخول لمن كلمته صحيحة. waits: الجهاز ينتظر، ورمزه يُحفظ فيه إذا كان جديداً */
export function passwordStep(
  db: Db,
  person: Person,
  { known, tokens }: { known: string | null; tokens: string[] },
  meta: RequestMeta,
): Promise<SignedIn | { waits: true; device: string | null }> {
  return db.asSystem(async (tx) => {
    if (known) {
      // حساب آخر فُتح له بعد أن فعّل حسابه الأول
      if (await isOwnerAlready(tx, person)) await claimAccounts(tx, person, meta);
      return onDevice(tx, person, known);
    }
    if (!(await ownsAccount(tx, person.phone))) return onNewDevice(tx, person, meta);
    if (await startsAccount(tx, person.phone)) {
      await claimAccounts(tx, person, meta);
      return onNewDevice(tx, person, meta);
    }
    if (!(await isOwnerAlready(tx, person))) {
      throw new AppError(409, "activation_needed", "احضر إلى فرعك ومعك هويتك لتفعيل حسابك");
    }
    return { waits: true, device: await ask(tx, person.id, tokens, meta) };
  });
}

/** أول جهاز بعد أن حضر وأخذ كلمته المؤقتة واختار غيرها. مرة واحدة لكل تفعيل */
const startsAccount = async (tx: Tx, phone: string): Promise<boolean> => {
  const started = await tx
    .update(merchantActivations)
    .set({ setUpAt: new Date() })
    .where(
      and(
        eq(merchantActivations.phone, phone),
        isNull(merchantActivations.decidedAt),
        isNull(merchantActivations.setUpAt),
      ),
    )
    .returning({ id: merchantActivations.id });
  return started.length > 0;
};

export const isOwnerAlready = async (tx: Tx, { id }: Pick<Person, "id">): Promise<boolean> =>
  (await tx.$count(
    merchantMembers,
    and(
      eq(merchantMembers.personId, id),
      eq(merchantMembers.job, "owner"),
      isNull(merchantMembers.stoppedAt),
    ),
  )) > 0;

/** الجهاز الذي طلب من قبل يبقى على طلبه أو على رفضه */
async function ask(
  tx: Tx,
  personId: string,
  tokens: string[],
  { userAgent }: RequestMeta,
): Promise<string | null> {
  await tx
    .delete(merchantDevices)
    .where(
      and(
        isHis(personId),
        inArray(merchantDevices.pending, ["waiting", "refused"]),
        lt(merchantDevices.lastUsedAt, sql`now() - make_interval(hours => ${WAITS_HOURS})`),
      ),
    );
  const [before] = await tx
    .select({ pending: merchantDevices.pending })
    .from(merchantDevices)
    .where(and(isHis(personId), inArray(merchantDevices.tokenHash, tokens.map(sha256))))
    .orderBy(desc(merchantDevices.lastUsedAt));
  if (before?.pending === "refused") {
    throw new AppError(
      403,
      "device_refused",
      "رُفض هذا الجهاز من جهازك الأول. إذا لم ترفضه أنت فراجع فرعك",
    );
  }
  if (before) return null;
  const waiting = await tx
    .select({ id: merchantDevices.id })
    .from(merchantDevices)
    .where(and(isHis(personId), IS_WAITING))
    .orderBy(asc(merchantDevices.lastUsedAt));
  const extra = waiting.slice(0, Math.max(0, waiting.length - MOST_WAITING + 1));
  for (const { id } of extra) await tx.delete(merchantDevices).where(eq(merchantDevices.id, id));
  const device = newToken();
  onlyRow(
    await tx
      .insert(merchantDevices)
      .values({ personId, tokenHash: sha256(device), userAgent, pending: "waiting" })
      .returning({ id: merchantDevices.id }),
  );
  return device;
}

export class NewDevices {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  waiting(personId: string): Promise<NewDevice[]> {
    return this.#db.asSystem(async (tx) => {
      const rows = await tx
        .select()
        .from(merchantDevices)
        .where(
          and(
            isHis(personId),
            IS_WAITING,
            sql`${merchantDevices.lastUsedAt} > now() - make_interval(hours => ${WAITS_HOURS})`,
          ),
        )
        .orderBy(asc(merchantDevices.lastUsedAt));
      return rows.map(({ id, userAgent, lastUsedAt }) => ({
        ...{ id, name: describeDevice(userAgent), askedAt: lastUsedAt.toISOString() },
      }));
    });
  }

  decide(personId: string, id: string, approve: boolean, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const decided = await tx
        .update(merchantDevices)
        .set({ pending: approve ? null : "refused", lastUsedAt: new Date() })
        .where(and(isHis(personId), IS_WAITING, eq(merchantDevices.id, id)))
        .returning({ id: merchantDevices.id });
      if (decided.length === 0) throw notFound("الجهاز");
      await logOf(tx, personId, approve ? "team.device_approved" : "team.device_refused", meta);
    });
  }
}

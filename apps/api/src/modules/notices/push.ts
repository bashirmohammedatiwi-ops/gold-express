/** هاتف كل جلسة، وما يخرج إليه من التنبيهات */
import { noticeText, type PushDevice } from "@dahab/shared";
import { and, asc, eq, gt, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchantSessions, notices, pushDevices, sessions } from "../../db/schema/index.ts";
import type { Push } from "../../lib/push.ts";

/** جلسة تطبيق التاجر، أو جلسة المندوب */
export type OnSession = { memberSessionId: string } | { sessionId: string };

const at = (session: OnSession) =>
  "sessionId" in session
    ? eq(pushDevices.sessionId, session.sessionId)
    : eq(pushDevices.memberSessionId, session.memberSessionId);

/** الهاتف نفسه إذا دخل منه شخص آخر يصير له وحده */
export const keepDevice = (
  db: Db,
  session: OnSession,
  { token, platform }: PushDevice,
): Promise<void> =>
  db.asSystem(async (tx) => {
    await tx.delete(pushDevices).where(and(at(session), ne(pushDevices.token, token)));
    const values = {
      ...{ memberSessionId: null, sessionId: null, ...session },
      ...{ platform, updatedAt: new Date() },
    };
    await tx
      .insert(pushDevices)
      .values({ token, ...values })
      .onConflictDoUpdate({ target: pushDevices.token, set: values });
  });

export const forgetDevice = (db: Db, session: OnSession): Promise<void> =>
  db.asSystem(async (tx) => {
    await tx.delete(pushDevices).where(at(session));
  });

const AT_ONCE = 50;
/** ما تأخر أكثر من هذا يبقى في التطبيق ولا يرن به هاتف. وبه لا يصل القديم كله يوم التشغيل */
const FRESH = sql`now() - interval '1 hour'`;

/** يرسل ما حان وقته ولم يُقرأ. ما فشل يعود دوره، والخبر كله في التطبيق على كل حال */
export async function sendNotices(db: Db, push: Push): Promise<void> {
  for (let batch = await claim(db); batch.length > 0; batch = await claim(db)) {
    const sent = await Promise.allSettled(batch.map((notice) => sendOne(db, push, notice)));
    const failed = batch.filter((_, index) => {
      const one = sent[index];
      return one?.status === "rejected" && !(one.reason instanceof PushRefused);
    });
    if (failed.length > 0) await release(db, failed);
    // تظهر في علامة المهام، فلا يتوقف الإرسال بصمت
    for (const one of sent) if (one.status === "rejected") throw one.reason;
  }
}

class PushRefused extends Error {}

type Claimed = typeof notices.$inferSelect;
const claim = (db: Db): Promise<Claimed[]> =>
  db.asSystem((tx) =>
    tx
      .update(notices)
      .set({ pushedAt: new Date() })
      .where(
        inArray(
          notices.id,
          tx
            .select({ id: notices.id })
            .from(notices)
            .where(
              and(
                ...[isNull(notices.pushedAt), isNull(notices.readAt)],
                ...[lte(notices.at, sql`now()`), gt(notices.at, FRESH)],
              ),
            )
            .orderBy(asc(notices.at))
            .limit(AT_ONCE)
            .for("update", { skipLocked: true }),
        ),
      )
      .returning(),
  );
const release = (db: Db, batch: readonly Claimed[]) =>
  db.asSystem(async (tx) => {
    const ids = batch.map(({ id }) => id);
    await tx.update(notices).set({ pushedAt: null }).where(inArray(notices.id, ids));
  });

async function sendOne(db: Db, push: Push, notice: Claimed): Promise<void> {
  const { title, text, opens } = noticeText(notice.kind, notice.data, notice.about);
  for (const token of await tokensOf(db, notice)) {
    const data = { notice: String(notice.id), what: opens.what, id: opens.id };
    const result = await push.send({ token, title, text, data });
    if (result === "refused") throw new PushRefused("the push provider refused a notice");
    if (result === "gone") {
      await db.asSystem((tx) => tx.delete(pushDevices).where(eq(pushDevices.token, token)));
    }
  }
}

/** هواتف دخل منها ويعمل عند هذا التاجر الآن. من بدّل إلى تاجر آخر يجد تنبيهاته حين يعود */
const tokensOf = (db: Db, { memberId, userId }: Claimed): Promise<string[]> =>
  db.asSystem(async (tx) => {
    const rows =
      userId === null
        ? await tx
            .select({ token: pushDevices.token })
            .from(pushDevices)
            .innerJoin(merchantSessions, eq(merchantSessions.id, pushDevices.memberSessionId))
            .where(
              and(
                eq(merchantSessions.memberId, memberId ?? 0),
                gt(merchantSessions.expiresAt, sql`now()`),
              ),
            )
        : await tx
            .select({ token: pushDevices.token })
            .from(pushDevices)
            .innerJoin(sessions, eq(sessions.id, pushDevices.sessionId))
            .where(
              and(
                ...[eq(sessions.userId, userId), isNull(sessions.revokedAt)],
                gt(sessions.expiresAt, sql`now()`),
              ),
            );
    return rows.map(({ token }) => token);
  });

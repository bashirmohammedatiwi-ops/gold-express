/**
 * يرسل ما كُتب وحان وقته. يسأل قبل كل رسالة: هل ما زالت مطلوبة، وهل يصح أن يرن الهاتف الآن؟
 * ما رفضته شركة الرسائل يُعاد بفواصل تطول. وما انقطع الاتصال أثناءه لا يُعاد وحده، فقد يكون وصل.
 */
import {
  MESSAGE_HOURS,
  MESSAGE_RETRY_MINUTES,
  type MessageMoment,
  type MessageReason,
  nextAllowed,
} from "@dahab/shared";
import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { messageDays, messageStops, phoneMessages } from "../../db/schema/index.ts";
import type { Messages } from "../../lib/messages.ts";
import { MessageNotSent } from "../../lib/otpiq.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { type MessageConfig, messagesOnAt } from "./phone-switch.ts";
import { templateOf } from "./templates.service.ts";

const AT_ONCE = 50;
/** أطول من أبطأ جواب. ما بقي بعده أخذه سيرفر توقف */
const STUCK = sql`now() - interval '5 minutes'`;

type Row = typeof phoneMessages.$inferSelect;
type Failure = "number" | "provider" | "unsure";
interface Done {
  job: Row;
  failure: Failure | null;
}
interface Hours {
  from: number;
  until: number;
}

export async function sendMessages(
  db: Db,
  config: MessageConfig,
  messages: Pick<Messages, "send">,
  now = new Date(),
): Promise<void> {
  await db.asSystem((tx) =>
    tx
      .update(phoneMessages)
      .set({ status: "failed", reason: "unsure" })
      .where(and(eq(phoneMessages.status, "sending"), lt(phoneMessages.sentAt, STUCK))),
  );
  for (;;) {
    const jobs = await take(db, config, now);
    if (jobs === null) return;
    const done = await Promise.all(jobs.map((job) => sendOne(messages, job)));
    if (done.length > 0) await db.asSystem((tx) => record(tx, done, now));
    // لا نكمل بآلاف الرسائل إلى شركة لا تقبل شيئاً. الباقي يُسأل في الدورة التالية
    const isDown = done.length > 0 && done.every(({ failure }) => failure && failure !== "number");
    if (isDown) return;
  }
}

async function sendOne(messages: Pick<Messages, "send">, job: Row): Promise<Done> {
  try {
    await messages.send(job.phone, job.text);
    return { job, failure: null };
  } catch (error) {
    return { job, failure: error instanceof MessageNotSent ? error.why : "unsure" };
  }
}

/** null إذا لم يبق ما حان وقته. وما لا يُرسل يخرج من الدور هنا، فلا يعود إليه */
const take = (db: Db, config: MessageConfig, now: Date): Promise<Row[] | null> =>
  db.asSystem(async (tx) => {
    const due = await tx
      .select()
      .from(phoneMessages)
      .where(and(eq(phoneMessages.status, "waiting"), lte(phoneMessages.nextAt, now)))
      .orderBy(asc(phoneMessages.nextAt), asc(phoneMessages.id))
      .limit(AT_ONCE)
      .for("update", { skipLocked: true });
    if (due.length === 0) return null;
    const judge = await judgeOf(tx, config, due, now);
    const jobs: Row[] = [];
    for (const row of due) {
      const verdict = judge(row);
      const next =
        verdict === null
          ? { status: "sending" as const, sentAt: sql`now()`, attempts: row.attempts + 1 }
          : verdict instanceof Date
            ? { nextAt: verdict }
            : { status: "skipped" as const, reason: verdict };
      const [saved] = await tx
        .update(phoneMessages)
        .set(next)
        .where(eq(phoneMessages.id, row.id))
        .returning();
      if (verdict === null && saved) jobs.push(saved);
    }
    return jobs;
  });

/** null تُرسل الآن، ووقت تنتظره، أو سبب تُترك له */
async function judgeOf(tx: Tx, config: MessageConfig, due: readonly Row[], now: Date) {
  const places = new Map<number, { isOn: boolean; hours: Hours }>();
  for (const branchId of new Set(due.map((row) => row.branchId))) {
    const { rules } = await workplaceOf(tx, branchId);
    places.set(branchId, {
      isOn: await messagesOnAt(tx, config, branchId),
      hours: { from: rules.messagesFrom, until: rules.messagesUntil },
    });
  }
  const live = new Set<MessageMoment>();
  for (const moment of new Set(due.flatMap((row) => row.moment ?? []))) {
    if ((await templateOf(tx, moment)).isOn) live.add(moment);
  }
  const phones = due.map(({ phone }) => phone);
  const stopped = await tx
    .select({ phone: messageStops.phone })
    .from(messageStops)
    .where(inArray(messageStops.phone, phones));
  const isStopped = new Set(stopped.map(({ phone }) => phone));

  return (row: Row): MessageReason | Date | null => {
    const place = places.get(row.branchId);
    if (!place?.isOn || (row.moment !== null && !live.has(row.moment))) return "off";
    if (isStopped.has(row.phone)) return "stopped";
    if (now.getTime() - row.createdAt.getTime() > MESSAGE_HOURS * 3_600_000) return "late";
    const at = nextAllowed(now, place.hours);
    return at > now ? at : null;
  };
}

/** نتيجة لم تعد لها رسالة تُرسل، لأن أحداً عدّها متوقفة، لا تغيّر شيئاً */
async function record(tx: Tx, done: readonly Done[], now: Date): Promise<void> {
  const days = new Map<number, { sent: number; parts: number }>();
  for (const { job, failure } of done) {
    const wait = failure === "provider" ? MESSAGE_RETRY_MINUTES[job.attempts - 1] : undefined;
    const { rowCount } = await tx
      .update(phoneMessages)
      .set(
        failure === null
          ? { status: "sent", reason: null, sentAt: sql`now()` }
          : wait === undefined
            ? { status: "failed", reason: failure }
            : {
                ...{ status: "waiting", reason: failure },
                nextAt: new Date(now.getTime() + wait * 60_000),
              },
      )
      .where(and(eq(phoneMessages.id, job.id), eq(phoneMessages.status, "sending")));
    if (failure !== null || !rowCount) continue;
    const day = days.get(job.branchId) ?? { sent: 0, parts: 0 };
    days.set(job.branchId, { sent: day.sent + 1, parts: day.parts + job.parts });
  }
  // بترتيب الفروع، فلا يقف سيرفران كل منهما على صف الآخر
  for (const [branchId, { sent, parts }] of [...days].sort(([a], [b]) => a - b)) {
    await tx
      .insert(messageDays)
      .values({ day: sql`(now() at time zone 'Asia/Baghdad')::date`, branchId, sent, parts })
      .onConflictDoUpdate({
        target: [messageDays.day, messageDays.branchId],
        set: {
          sent: sql`${messageDays.sent} + ${sent}`,
          parts: sql`${messageDays.parts} + ${parts}`,
        },
      });
  }
}

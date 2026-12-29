/** ما أُخبر به التاجر وموظفوه والمندوب، والهواتف التي يصلها */
import { NOTICE_KINDS, type NoticeData, PUSH_PLATFORMS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";
import { merchantMembers, merchantSessions } from "./merchant-team.ts";
import { sessions, users } from "./users.ts";

/** سطر لكل من يصله، فلكل واحد ما قرأه */
export const notices = pgTable(
  "notices",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    memberId: integer("member_id"),
    merchantId: integer("merchant_id"),
    userId: uuid("user_id").references(() => users.id),
    kind: text("kind", { enum: NOTICE_KINDS }).notNull(),
    /** رقم ما يفتحه. وبه يُطفأ حين ينتهي ما ينتظره */
    about: text("about").notNull(),
    data: jsonb("data").$type<NoticeData[keyof NoticeData]>().notNull(),
    /** متى يراه. صاحب الحساب يصله ما لم يجب عنه موظفه، بعد وقت */
    at: instant("at").notNull().defaultNow(),
    readAt: instant("read_at"),
    /** خرج إلى الهاتف، أو أُرسل مثله قبل قليل */
    pushedAt: instant("pushed_at"),
  },
  (t) => [
    foreignKey({
      name: "notices_member",
      columns: [t.memberId, t.merchantId],
      foreignColumns: [merchantMembers.id, merchantMembers.merchantId],
    }),
    check(
      "notices_one_reader",
      sql`num_nonnulls(${t.memberId}, ${t.userId}) = 1
        and (${t.memberId} is null) = (${t.merchantId} is null)`,
    ),
    index("notices_member_idx").on(t.memberId, t.id).where(sql`${t.memberId} is not null`),
    index("notices_user_idx").on(t.userId, t.id).where(sql`${t.userId} is not null`),
    index("notices_unread_idx").on(t.kind, t.about).where(sql`${t.readAt} is null`),
    index("notices_at_idx").on(t.at),
  ],
);

/** هاتف واحد لكل جلسة، ويزول بخروجها. الرمز يعطيه مزوّد الإشعارات للتطبيق على هذا الهاتف */
export const pushDevices = pgTable(
  "push_devices",
  {
    token: text("token").primaryKey(),
    platform: text("platform", { enum: PUSH_PLATFORMS }).notNull(),
    memberSessionId: uuid("member_session_id")
      .unique()
      .references(() => merchantSessions.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .unique()
      .references(() => sessions.id, { onDelete: "cascade" }),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("push_devices_one_session", sql`num_nonnulls(${t.memberSessionId}, ${t.sessionId}) = 1`),
  ],
);

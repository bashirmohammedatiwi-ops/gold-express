/** آخر نجاح لكل ما يعمل وحده: المهام، والنسخ الاحتياطي، والرسائل. منه نعرف ما سكت دون أن يشتكي أحد */
import { pgTable, text } from "drizzle-orm/pg-core";
import { instant } from "./columns.ts";

export const systemSigns = pgTable("system_signs", {
  /** من SIGNS في lib/signs.ts. النسخ الاحتياطي يكتبها من خارج السيرفر */
  key: text("key").primaryKey(),
  /** فارغ: لم ينجح من قبل */
  okAt: instant("ok_at"),
  /** بداية الفشل المستمر، ويمحوها أول نجاح */
  failingSince: instant("failing_since"),
});

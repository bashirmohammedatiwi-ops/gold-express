/** تنبيهات التاجر والمندوب في تطبيقيهما، والهاتف الذي تصله */
import { z } from "zod";
import { NOTICE_TARGETS, PUSH_PLATFORMS } from "../notices.ts";
import { idText } from "./fields.ts";

const noticeId = z.number().int().positive();
export const noticeSchema = z.object({
  id: noticeId,
  at: z.string(),
  /** بكلماتنا، فلا يعجز تطبيق قديم عن نوع جديد */
  title: z.string(),
  text: z.string(),
  isRead: z.boolean(),
  /** ما لا يعرفه التطبيق من what يُقرأ ولا يُفتح */
  opens: z.object({ what: z.enum(NOTICE_TARGETS), id: z.string() }),
});
export type Notice = z.infer<typeof noticeSchema>;
export const noticeListQuery = z.object({ cursor: idText.optional() });
export const noticeListSchema = z.object({
  items: z.array(noticeSchema),
  nextCursor: z.number().int().nullable(),
  unread: z.number().int(),
});
export type NoticeList = z.infer<typeof noticeListSchema>;
export const unreadSchema = z.object({ unread: z.number().int() });
/** هذا وحده، أو هو وما قبله: ما ظهر على الشاشة، لا ما وصل بعدها */
export const noticeReadBody = z.object({ id: noticeId, andOlder: z.boolean() }).strict();

export const pushDeviceBody = z
  .object({ token: z.string().min(20).max(4096), platform: z.enum(PUSH_PLATFORMS) })
  .strict();
export type PushDevice = z.output<typeof pushDeviceBody>;

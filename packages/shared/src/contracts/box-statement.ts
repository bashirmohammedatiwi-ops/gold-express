/** كشف صندوق موظف: ما كان فيه، وما دخل وما خرج، وما بقي */
import { z } from "zod";
import { ENTRY_KIND_CODES } from "../money.ts";
import { paperSchema } from "../papers.ts";
import { id, idText } from "./fields.ts";
import { reportQuery } from "./reports.ts";

const money = z.number().int();

export const boxListQuery = z.object({
  branchId: idText.optional(),
  /** صناديق الإدارة العامة وحدها */
  office: z.stringbool().optional(),
});
export const boxListSchema = z.array(
  z.object({
    id,
    ownerName: z.string(),
    branchId: id.nullable(),
    branchName: z.string().nullable(),
    /** أُوقف حسابه أو نُقل، وبقي صندوقه في سجل الفرع */
    isActive: z.boolean(),
  }),
);
export type BoxListItem = z.infer<typeof boxListSchema>[number];

export const boxStatementQuery = reportQuery.safeExtend({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const boxStatementSchema = z.object({
  ownerName: z.string(),
  branchName: z.string().nullable(),
  /** أول المدة + ما دخل − ما خرج = آخر المدة */
  opening: money,
  in: money,
  out: money,
  closing: money,
  /** الحركات المسموح بها في الفترة كلها قبل تقسيمها إلى صفحات */
  byKind: z.array(
    z.object({
      kind: z.enum(ENTRY_KIND_CODES),
      count: z.number().int(),
      in: money,
      out: money,
      net: money,
    }),
  ),
  items: z.array(
    z.object({
      entryId: id,
      at: z.string(),
      kind: z.enum(ENTRY_KIND_CODES),
      /** الموجب دخل، والسالب خرج */
      amount: money,
      /** ما بقي في الصندوق بعدها */
      balance: money,
      /** من سلّم المال أو أخذه: مندوب، أو تاجر، أو موظف */
      otherName: z.string().nullable(),
      actorName: z.string().nullable(),
      note: z.string().nullable(),
      paper: paperSchema.nullable(),
    }),
  ),
  count: z.number().int(),
  /** يفتحه صاحبه: يراه حتى آخر جرد له، فلا يعرف كم يجب أن يكون فيه قبل أن يعدّه */
  isOwn: z.boolean(),
  /** وقت ذلك الجرد. null لمن لم يجرد صندوقه بعد، ولمن يراجعه */
  untilCheck: z.string().nullable(),
});
export type BoxStatement = z.infer<typeof boxStatementSchema>;
export type BoxStatementLine = BoxStatement["items"][number];

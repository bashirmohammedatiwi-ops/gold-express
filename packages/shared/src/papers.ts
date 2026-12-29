/** الورقة وراء كل حركة في الدفتر: ما يُفتح ليُعرف من أين جاءت */
import { z } from "zod";

export const PAPERS = {
  shipment: "الشحنة",
  closing: "استلام النقد",
  transfer: "نقل النقد",
  check: "الجرد",
  payout: "الدفعة",
  expense: "المصروف",
  case: "القضية",
  charge: "الخصم",
  advance: "السلفة",
  carrier: "حساب الشركة",
  opening: "دفعة النقل",
} as const;
export type PaperKind = keyof typeof PAPERS;
const PAPER_KINDS = Object.keys(PAPERS) as [PaperKind, ...PaperKind[]];

/** الشحنة برقمها المكتوب على ملصقها، وغيرها برقم سجله */
export const paperSchema = z.object({ kind: z.enum(PAPER_KINDS), id: z.string() });
export type Paper = z.infer<typeof paperSchema>;

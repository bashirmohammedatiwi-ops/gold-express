/** بلاغات المندوب من هاتفه، والرد عليها */
import { z } from "zod";
import { COURIER_REPORT_KINDS } from "../courier-reports.ts";
import { amount, id, idText, optionalText, phoneClock, writtenText } from "./fields.ts";

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

/** موقعه قد يتأخر، فيُرسل البلاغ أولاً ثم يُعاد بالرقم نفسه ومعه الموقع */
export const courierReportBody = z
  .object({
    /** يولده الهاتف عند الضغط، فلا يُفتح مرتين إذا أُرسل مرتين */
    requestId: z.uuid(),
    kind: z.enum(COURIER_REPORT_KINDS),
    at: phoneClock,
    /** ساعة الهاتف الآن. فرقها عن ساعة السيرفر يصحح `at` */
    sentAt: phoneClock,
    number: z.string().max(40).optional(),
    amount: amount.optional(),
    place: optionalText(200).optional(),
    lat: lat.optional(),
    lng: lng.optional(),
  })
  .strict()
  .refine(({ kind, number }) => kind !== "lost" || number, {
    path: ["number"],
    message: "اختر الشحنة",
  })
  .refine(({ kind, amount }) => kind !== "cash" || amount, {
    path: ["amount"],
    message: "اكتب المبلغ التقريبي",
  })
  .refine(({ lat, lng }) => (lat === undefined) === (lng === undefined), {
    path: ["lng"],
    message: "الموقع رقمان",
  });

/** كما يراه صاحبه في هاتفه */
export const ownReportSchema = z.object({
  requestId: z.uuid(),
  kind: z.enum(COURIER_REPORT_KINDS),
  at: z.string(),
  number: z.string().nullable(),
  amount: z.number().int().nullable(),
  /** null إذا لم تُفتح له قضية، والمشرف ينظر فيه */
  caseId: id.nullable(),
  hasLocation: z.boolean(),
  answer: z.string().nullable(),
  answeredByName: z.string().nullable(),
});
export type OwnReport = z.infer<typeof ownReportSchema>;

export const courierReportSchema = ownReportSchema.omit({ hasLocation: true }).extend({
  id,
  courierId: z.uuid(),
  courierName: z.string(),
  courierPhone: z.string(),
  branchId: id,
  branchName: z.string(),
  place: z.string().nullable(),
  lat: lat.nullable(),
  lng: lng.nullable(),
  answeredAt: z.string().nullable(),
});
export type CourierReport = z.infer<typeof courierReportSchema>;

/** بقضية: كل ما وصل عنها. وبلا قضية: ما ينتظر رداً */
export const courierReportsQuery = z.object({
  branchId: idText.optional(),
  caseId: idText.optional(),
});
export const reportAnswerBody = z
  .object({
    answer: writtenText().min(1, "اكتب الرد").max(400),
    expectedUserId: z.uuid().optional(),
  })
  .strict();

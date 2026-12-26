/** إثبات تسليم شحنة: ما يحتاجه المندوب عند الباب، وما يراه موظف المتابعة وصفحة الشحنة */
import { z } from "zod";
import { geoPointSchema } from "../delivery-place.ts";
import { CODE_WAY_CODES, DELIVERY_CODE, PROOF_NEEDS } from "../delivery-proof.ts";
import { toLatinDigits } from "../phone.ts";
import { id, instant } from "./fields.ts";
import { photoSchema } from "./photos.ts";

/** ما يكفي هاتف المندوب ليعرف الخطوة التالية */
export const stopProofSchema = z.object({
  need: z.enum(PROOF_NEEDS),
  /** الرمز الذي كُتب صحيحاً في هذه الزيارة */
  code: z.enum(CODE_WAY_CODES).nullable(),
});
export type StopProof = z.infer<typeof stopProofSchema>;

export const proofSchema = stopProofSchema.extend({
  codes: z.array(
    z.object({
      way: z.enum(CODE_WAY_CODES),
      sentAt: instant,
      usedAt: instant.nullable(),
      /** من أصدر الرمز البديل */
      issuedByName: z.string().nullable(),
    }),
  ),
  photos: z.array(
    z.object({
      /** null: سجلها المندوب، وما زالت في هاتفه تنتظر الإنترنت */
      id: id.nullable(),
      takenAt: instant.nullable(),
      sentAt: instant,
    }),
  ),
  /** ما صوّره التاجر قبل أن يسلّمها لنا */
  packed: z.array(photoSchema),
  /** أين سُلّمت. null لما لم يُسلَّم من هاتف المندوب */
  delivered: z
    .object({
      /** null: لم يعطِ الهاتف موقعه */
      place: geoPointSchema.nullable(),
      /** عن آخر مكان استلم فيه الزبون برمزه. null إذا لم نعرفه */
      meters: z.number().int().nullable(),
      isFar: z.boolean(),
    })
    .nullable(),
  /** مع مندوب غير القارئ، وتحتاج رمزاً، ويحق له أن يساعده */
  mayHelp: z.boolean(),
});
export type DeliveryProof = z.infer<typeof proofSchema>;

/** لمن يصل الرمز */
export const codeToBody = z.object({ to: z.enum(["customer", "owner"]) }).strict();
export const deliveryCodeBody = z
  .object({
    code: z
      .string()
      .trim()
      .transform(toLatinDigits)
      .refine((code) => new RegExp(`^\\d{${DELIVERY_CODE.digits}}$`).test(code), {
        message: `الرمز ${DELIVERY_CODE.digits} أرقام`,
      }),
  })
  .strict();
/** يُقرأ للزبون في المكالمة نفسها، ولا يُعرض مرة ثانية */
export const substituteCodeSchema = z.object({ code: z.string(), expiresAt: instant });
export type SubstituteCode = z.infer<typeof substituteCodeSchema>;

/** يولده الهاتف عند التقاطها، فلا تُحفظ مرتين إذا أُرسلت مرتين */
export const courierPhotoParam = z.object({ id: z.uuid() });
export const courierPhotoQuery = z.object({
  number: z.string().max(40),
  takenAt: z.iso.datetime(),
});

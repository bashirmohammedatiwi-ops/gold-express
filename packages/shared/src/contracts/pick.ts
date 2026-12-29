/** الإسناد المباشر بالمسح */
import { z } from "zod";
import { MOST_BULK } from "./bulk.ts";
import { parcelChoiceSchema } from "./error.ts";
import { text } from "./fields.ts";

/** مسحة في إسناد مباشر. لا تُسند حتى تُعتمد القائمة كلها */
export const pickBody = z.object({
  courierId: z.uuid(),
  day: z.iso.date(),
  code: text(120),
  /** كم مسح قبلها، فيُعرف متى تمتلئ حمولته */
  picked: z.number().int().min(0).max(MOST_BULK),
});
export const pickedSchema = z.object({
  number: z.string().nullable(),
  name: z.string().nullable(),
  /** asks: تدخل القائمة، ويُسأل عنها عند الاعتماد */
  answer: z.enum(["picked", "asks", "refused"]),
  message: z.string().nullable(),
  choices: z.array(parcelChoiceSchema).optional(),
});
export type Picked = z.infer<typeof pickedSchema>;

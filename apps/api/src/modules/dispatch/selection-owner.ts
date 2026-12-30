/** قائمة مسح أو اختيار فُتحت قبل تبديل حساب الموظف في نافذة أخرى. */
import { z } from "zod";
import { AppError } from "../../lib/errors.ts";

export const selectionOwner = { expectedUserId: z.uuid().optional() };

export function verifySelectionOwner(actorId: string, expectedUserId?: string) {
  if (expectedUserId !== undefined && expectedUserId !== actorId) {
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح قائمة الاختيار من جديد.");
  }
}

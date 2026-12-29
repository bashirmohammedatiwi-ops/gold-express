/** هل تخرج رسائل هاتف؟ مفتاح واحد في «الأقسام الاختيارية»، وشركة ترسلها. بلا أحدهما لا يُكتب شيء ولا يخرج */
import type { Config } from "../../config.ts";
import type { Tx } from "../../db/client.ts";
import { AppError } from "../../lib/errors.ts";
import { messagesReach } from "../../lib/messages.ts";
import { isModuleOnAt } from "../../lib/switches.ts";

export const PHONE_MESSAGES = "phone-messages";
export type MessageConfig = Pick<Config, "MESSAGES" | "TRAINING">;

export const messagesOnAt = async (
  tx: Tx,
  config: MessageConfig,
  branchId: number,
): Promise<boolean> => messagesReach(config) && isModuleOnAt(tx, PHONE_MESSAGES, branchId);

export const messagesAreOff = () =>
  new AppError(409, "messages_off", "رسائل الهاتف مطفأة. شغّلها من «الأقسام الاختيارية» أولاً");

/** ما يحدث للربط بعد أن بدأ: نخبر به نظام الشريك، وينتهي إذا أوقفه صاحب الحساب */
import { type ApiMerchant, PARTNER_LINK_LABELS } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { partnerLinks } from "../../db/schema/index.ts";
import { tellMerchant } from "../webhooks/tell.ts";

export type LinkRow = typeof partnerLinks.$inferSelect;

/** لا يعرف الشريك رقم الحساب عندنا قبل موافقة صاحبه */
export const toApiMerchant = ({ merchantId, reference, name, status }: LinkRow): ApiMerchant => ({
  id: status === "active" ? merchantId : null,
  ...{ reference, name, status, status_text: PARTNER_LINK_LABELS[status] },
});

export const tellPartner = (tx: Tx, link: LinkRow): Promise<void> =>
  tellMerchant(
    tx,
    { merchantId: link.partnerId, storeId: null, mode: "live" },
    "merchant.updated",
    toApiMerchant(link),
  );

/** لا يفعل شيئاً لمفتاح ليس لشريك */
export async function endLinkOf(tx: Tx, keyId: number): Promise<void> {
  const [link] = await elevated(tx, () =>
    tx
      .update(partnerLinks)
      .set({ status: "ended", decidedAt: new Date() })
      .where(eq(partnerLinks.keyId, keyId))
      .returning(),
  );
  if (link) await tellPartner(tx, link);
}

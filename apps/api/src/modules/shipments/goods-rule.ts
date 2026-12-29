/** قيمة البضاعة وصورتها عند إضافة الشحنة، كما يطلبها فرع المصدر في أرقام عمله */
import {
  type GoodsAsked,
  goodsAsked,
  NO_GOODS_PHOTO,
  NO_GOODS_VALUE,
  needsGoodsPhoto,
  needsGoodsValue,
} from "@dahab/shared";
import { elevated, type Tx } from "../../db/client.ts";
import { invalidField } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";

/** أرقام الفرع لا يراها التاجر ولا موظف فرع آخر، وهذا ما يخصهما منها */
export const goodsAskedAt = (tx: Tx, branchId: number): Promise<GoodsAsked> =>
  elevated(tx, async () => goodsAsked((await workplaceOf(tx, branchId)).rules));

interface Goods {
  codAmount: number;
  declaredValue: number | null;
}

/** photos تكون undefined لمن لا يستطيع إرسال صورة: ملف إكسل، ونسخة قديمة من التطبيق */
export async function assertGoods(
  tx: Tx,
  originBranchId: number,
  goods: Goods,
  photos: readonly number[] | undefined,
): Promise<void> {
  const asked = await goodsAskedAt(tx, originBranchId);
  if (goods.declaredValue === null && needsGoodsValue(asked, goods)) {
    throw invalidField("declaredValue", NO_GOODS_VALUE);
  }
  if (photos?.length === 0 && needsGoodsPhoto(asked, goods)) {
    throw invalidField("photoIds", NO_GOODS_PHOTO);
  }
}

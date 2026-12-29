/** ما نسأل عنه من البضاعة عند إضافة الشحنة: قيمتها وصورتها، كما يحدد فرع المصدر */
import { GOODS_ASKS, type GoodsAsk, type WorkRules } from "./work-rules.ts";

export interface GoodsAsked {
  value: GoodsAsk;
  photo: GoodsAsk;
  /** حدّا «لازمة ضمن مبلغ» */
  from: number;
  to: number;
}

export const goodsAsked = (rules: WorkRules): GoodsAsked => ({
  value: GOODS_ASKS[rules.goodsValue] ?? "optional",
  photo: GOODS_ASKS[rules.goodsPhoto] ?? "off",
  from: rules.goodsFrom,
  to: rules.goodsTo,
});

interface Goods {
  codAmount: number;
  declaredValue: number | null;
}
const isNeeded = (ask: GoodsAsk, { from, to }: GoodsAsked, amount: number): boolean =>
  ask === "required" || (ask === "range" && amount >= from && amount <= to);

/** المبلغ وحده يحدد، لأن القيمة هي ما نسأل عنه */
export const needsGoodsValue = (asked: GoodsAsked, { codAmount }: Pick<Goods, "codAmount">) =>
  isNeeded(asked.value, asked, codAmount);
/** المدفوعة مسبقاً بلا مبلغ، وقيمتها المعلنة تقول كم هي غالية */
export const needsGoodsPhoto = (asked: GoodsAsked, { codAmount, declaredValue }: Goods): boolean =>
  isNeeded(asked.photo, asked, Math.max(codAmount, declaredValue ?? 0));

export const NO_GOODS_VALUE = "اكتب قيمة البضاعة، يطلبها فرعنا لهذه الشحنة";
export const NO_GOODS_PHOTO = "صوّر البضاعة، يطلبها فرعنا لهذه الشحنة";

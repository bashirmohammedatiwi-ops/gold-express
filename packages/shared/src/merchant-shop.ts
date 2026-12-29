/** بضاعة التاجر المحفوظة، ومتاجره في الحساب الواحد */

export const MOST_GOODS = 500;
/** أنواع في طلب واحد */
export const MOST_GOODS_LINES = 20;
export const MOST_STORES = 20;
/** كما يسع وصف الشحنة */
export const GOODS_TEXT_MAX = 300;

interface GoodsLine {
  name: string;
  count: number;
}
/** ما يُكتب في وصف الشحنة وعلى ملصقها: «قميص أزرق ×2، حزام» */
export const goodsText = (lines: readonly GoodsLine[]): string =>
  lines.map(({ name, count }) => (count === 1 ? name : `${name} ×${count}`)).join("، ");

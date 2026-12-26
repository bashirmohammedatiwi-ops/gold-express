/** رابط صفحة الزبون، وبعده الرمز العشوائي للشحنة. يُطبع على الملصق ويُرسل في رسائل الزبون */
import type { Config } from "../config.ts";

export const trackingBase = ({ WEB_ORIGIN }: Pick<Config, "WEB_ORIGIN">) => `${WEB_ORIGIN}/t/`;

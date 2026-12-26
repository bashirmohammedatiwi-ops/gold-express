import type { GeoPoint } from "@dahab/shared";

/** يفتح المكان في تطبيق الخرائط على الهاتف، وفي صفحة على الحاسوب */
export const mapOf = ({ lat, lng }: GeoPoint): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** محافظة ومنطقة كتبهما نظام آخر نصاً. ما فيه شك يبقى null، لأن المنطقة تحدد الأجرة */
import { simplify } from "./arabic-text.ts";
import type { Area } from "./contracts/areas.ts";
import { GOVERNORATE_CODES, GOVERNORATES, type Governorate } from "./governorates.ts";

type KnownArea = Pick<Area, "id" | "governorate" | "name">;

/** مراكز المحافظات تُكتب كثيراً مكان اسمها، والاسم الإنجليزي له أكثر من هجاء */
const OTHER_NAMES: Record<string, Governorate> = {
  الموصل: "nineveh",
  الحله: "babil",
  الديوانيه: "qadisiyah",
  الناصريه: "dhiqar",
  العماره: "maysan",
  السماوه: "muthanna",
  الكوت: "wasit",
  الرمادي: "anbar",
  بعقوبه: "diyala",
  تكريت: "salahaddin",
  ...{ mosul: "nineveh", ninawa: "nineveh", ninewa: "nineveh", basrah: "basra", arbil: "erbil" },
  ...{ sulaimaniyah: "sulaymaniyah", sulaimani: "sulaymaniyah", dohuk: "duhok", babylon: "babil" },
  ...{ thiqar: "dhiqar", salahaldin: "salahaddin", missan: "maysan", qadissiya: "qadisiyah" },
  ...{ kerbala: "karbala", diwaniyah: "qadisiyah" },
};

/** «محافظة النجف» و«نجف» و«Al-Najaf» اسم واحد */
const keyOf = (name: string): string =>
  simplify(name)
    .trim()
    .toLowerCase()
    .replace(/^محافظه\s+/, "")
    .replace(/^al[\s-]/, "")
    .replace(/[\s\-_']/g, "")
    .replace(/^ال/, "");

const BY_NAME = new Map<string, Governorate>([
  ...GOVERNORATE_CODES.map((code) => [keyOf(GOVERNORATES[code]), code] as const),
  ...GOVERNORATE_CODES.map((code) => [code, code] as const),
  ...Object.entries(OTHER_NAMES).map(([name, code]) => [keyOf(name), code] as const),
]);
/** كل ما تُكتب به بالعربية، بالحروف الموحدة وبلا «ال» */
export const WRITTEN_GOVERNORATES: readonly (readonly [name: string, code: Governorate])[] = [
  ...GOVERNORATE_CODES.map((code) => [simplify(GOVERNORATES[code]), code] as const),
  ...Object.entries(OTHER_NAMES).filter(([name]) => /[\u0621-\u064a]/.test(name)),
].map(([name, code]) => [name.replace(/^ال/, ""), code] as const);
export const governorateNamed = (name: string): Governorate | null =>
  BY_NAME.get(keyOf(name)) ?? null;

/** يُحفظ به معنى اسم كتبه التاجر، فيُعرف في المرة القادمة */
export const placeKey = (written: string): string => simplify(written).trim().replace(/\s+/g, " ");

/**
 * المنطقة إذا بدأ بها جزء من العنوان: «حي السعد، قرب المدرسة».
 * أما «قرب حي السعد» فقد تكون في الحي الذي بجانبه، فلا يُختار.
 */
export function areaWritten(
  written: string,
  governorate: Governorate,
  areas: readonly KnownArea[],
): number | null {
  const parts = written.split(/[\n،,|/-]/).map(placeKey);
  const found = areas
    .filter((area) => area.governorate === governorate)
    .map(({ id, name }) => ({ id, name: placeKey(name) }))
    .filter(({ name }) => parts.some((part) => part === name || part.startsWith(`${name} `)));
  // «حي الحسين الجديد» يغلب «حي الحسين»
  const exact = found.filter(
    ({ name }) => !found.some((other) => other.name !== name && other.name.startsWith(name)),
  );
  const [only, another] = exact;
  return only && !another ? only.id : null;
}

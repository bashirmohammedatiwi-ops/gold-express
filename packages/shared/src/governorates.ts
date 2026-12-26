export const GOVERNORATES = {
  baghdad: "بغداد",
  basra: "البصرة",
  nineveh: "نينوى",
  erbil: "أربيل",
  sulaymaniyah: "السليمانية",
  duhok: "دهوك",
  halabja: "حلبجة",
  kirkuk: "كركوك",
  najaf: "النجف",
  karbala: "كربلاء",
  babil: "بابل",
  anbar: "الأنبار",
  diyala: "ديالى",
  salahaddin: "صلاح الدين",
  wasit: "واسط",
  maysan: "ميسان",
  dhiqar: "ذي قار",
  muthanna: "المثنى",
  qadisiyah: "القادسية",
} as const;

export type Governorate = keyof typeof GOVERNORATES;
export const GOVERNORATE_CODES = Object.keys(GOVERNORATES) as [Governorate, ...Governorate[]];

const KURDISTAN: readonly Governorate[] = ["erbil", "sulaymaniyah", "duhok", "halabja"];
/** الطوارئ من هاتف المندوب: رقم موحد في الاتحاد، والإسعاف في الإقليم له رقمه */
export const emergencyPhoneOf = (governorate: Governorate): string =>
  KURDISTAN.includes(governorate) ? "112" : "911";

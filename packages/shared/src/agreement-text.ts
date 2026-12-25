/** الاتفاق مكتوباً للقارئ */
import type { Agreement } from "./contracts/agreements.ts";
import { formatDate } from "./format.ts";
import { GOVERNORATES } from "./governorates.ts";

type Rate = Agreement["rates"][number];

/** وجهة السطر بالكلام: منطقة، أو محافظة كلها أو جزء منها، أو كل المناطق */
export function rateDestination({ areaName, governorate, isCenter }: Rate): string {
  if (governorate === null) return "كل المناطق";
  const name = GOVERNORATES[governorate];
  if (areaName !== null) return `${name}، ${areaName}`;
  if (isCenter === null) return `${name} كلها`;
  return isCenter ? `مركز ${name}` : `أطراف ${name}`;
}

export function agreementPeriod({
  startsAt,
  endsAt,
}: Pick<Agreement, "startsAt" | "endsAt">): string {
  const from = startsAt === null ? "من يوم الموافقة" : `من ${formatDate(startsAt)}`;
  return endsAt === null ? `${from}، بلا نهاية` : `${from} إلى ${formatDate(endsAt)}`;
}

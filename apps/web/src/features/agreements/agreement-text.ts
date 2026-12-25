import { type Agreement, GOVERNORATES } from "@dahab/shared";
import { formatDate } from "@/lib/format";

type Rate = Agreement["rates"][number];

/** وجهة السطر بالكلام: منطقة، أو محافظة كلها أو جزء منها، أو كل المناطق */
export function destinationOf({ areaName, governorate, isCenter }: Rate): string {
  if (governorate === null) return "كل المناطق";
  const name = GOVERNORATES[governorate];
  if (areaName !== null) return `${name}، ${areaName}`;
  if (isCenter === null) return `${name} كلها`;
  return isCenter ? `مركز ${name}` : `أطراف ${name}`;
}

export function periodOf({ startsAt, endsAt }: Pick<Agreement, "startsAt" | "endsAt">): string {
  const from = startsAt === null ? "من يوم الموافقة" : `من ${formatDate(startsAt)}`;
  return endsAt === null ? `${from}، بلا نهاية` : `${from} إلى ${formatDate(endsAt)}`;
}

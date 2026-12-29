import type { CodeSource, MemberMe, MemberPower } from "@dahab/shared";
import { GOVERNORATES, memberCan } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { RARELY } from "@/lib/queries";

export const memberMeQuery = queryOptions({
  queryKey: ["merchant-me"],
  queryFn: () => api<MemberMe>("/merchant-app/me"),
  staleTime: RARELY,
});

/** من أين يأتي الرمز: رسالة إلى الهاتف، أو تطبيق المصادقة قبل أن تعمل الرسائل */
export const codeSourceQuery = queryOptions({
  queryKey: ["merchant-code-source"],
  queryFn: () => api<{ from: CodeSource }>("/merchant-app/auth"),
  staleTime: RARELY,
});

export type MemberNow = NonNullable<MemberMe["current"]>;

/** من يعمل الآن وعند أي تاجر. الإطار لا يعرض شاشة قبل أن يعرفه */
export function useMember(): MemberNow {
  const { data } = useQuery(memberMeQuery);
  if (!data?.current) throw new Error("useMember is only for screens inside the portal");
  return data.current;
}

/** هل هذا من عمله؟ السيرفر يسأل السؤال نفسه مع كل طلب، وهذا لما يظهر أمامه فقط */
export function useCan(power: MemberPower): boolean {
  return memberCan(useMember(), power);
}

/** ما يعمل فيه هذا الموظف. من لم يُقيَّد بمحافظات فكلها له */
export function useGovernorates(): Record<string, string> {
  const { governorates } = useMember();
  if (governorates.length === 0) return GOVERNORATES;
  return Object.fromEntries(governorates.map((code) => [code, GOVERNORATES[code]]));
}

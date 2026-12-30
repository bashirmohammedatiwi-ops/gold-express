import { useQuery } from "@tanstack/react-query";
import { meQuery } from "./queries";

/** يختلف ما يراه الموظف حتى داخل الفرع نفسه بحسب من فتح التذكرة ومن تتعلق به الشكوى. */
export function useTicketScope() {
  const { data, isSuccess } = useQuery(meQuery);
  if (!data || !isSuccess) return "";
  const { user, cover } = data;
  return JSON.stringify([
    user.id,
    cover?.id,
    user.scope,
    user.regionId,
    user.branchId,
    user.role,
    user.permissions.toSorted(),
  ]);
}

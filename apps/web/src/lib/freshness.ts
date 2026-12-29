import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { RequestError } from "./api";

/** أسماء وقوائم تُقرأ مرة ولا يعمل عليها أحد، فلا تجعل الشاشة تبدو قديمة */
const BACKGROUND = new Set([
  ...["me", "modules", "branches", "branch-names", "regions", "areas", "roles", "server-kind"],
  ...["saved-searches", "work-rules", "my-charges", "setup-file"],
]);

/** ما تعرضه الشاشة المفتوحة الآن من السيرفر */
const shown = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .filter((query) => query.isActive() && !BACKGROUND.has(String(query.queryKey[0])));

function useQueries<T extends string | number | boolean>(
  read: (client: QueryClient) => T,
  empty: T,
): T {
  const client = useQueryClient();
  return useSyncExternalStore(
    (notify) => client.getQueryCache().subscribe(notify),
    () => read(client),
    () => empty,
  );
}

/** أقدم ما في الشاشة. 0 قبل أن يصل شيء */
export const useUpdatedAt = (): number =>
  useQueries((client) => {
    const times = shown(client).flatMap(({ state }) => state.dataUpdatedAt || []);
    return times.length === 0 ? 0 : Math.min(...times);
  }, 0);

export const useIsRefreshing = (): boolean =>
  useQueries(
    (client) => shown(client).some(({ state }) => state.fetchStatus === "fetching"),
    false,
  );

/** آخر ما سألناه لم يصل السيرفر */
const lostServer = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .some(
      (query) =>
        query.isActive() &&
        query.state.error instanceof RequestError &&
        query.state.error.code === "offline",
    );

const onNetwork = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

/** الجهاز بلا شبكة، أو الشبكة موجودة والسيرفر لا يجيب */
export function useIsOffline(): boolean {
  const isLost = useQueries(lostServer, false);
  const isOnline = useSyncExternalStore(
    onNetwork,
    () => navigator.onLine,
    () => true,
  );
  return isLost || !isOnline;
}

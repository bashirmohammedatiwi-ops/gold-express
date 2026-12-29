import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { isOffline } from "./api";
import { RARELY } from "./queries";

/** أسماء الفروع وعدّاد القائمة وما يشبهها طُلب لها عمر طويل، فلا تجعل الشاشة تبدو قديمة */
const isBackground = ({ observers }: { observers: { options: { staleTime?: unknown } }[] }) =>
  observers.every(
    ({ options: { staleTime } }) => staleTime === "static" || Number(staleTime) >= RARELY,
  );

const active = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .filter((query) => query.isActive());

/** ما تعرضه الشاشة المفتوحة الآن من السيرفر */
const shown = (client: QueryClient) => active(client).filter((query) => !isBackground(query));

function useQueries<T extends number | boolean>(read: (client: QueryClient) => T, empty: T): T {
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

const onNetwork = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

/** الجهاز بلا شبكة، أو الشبكة موجودة وآخر ما سألناه لم يصل السيرفر */
export function useIsOffline(): boolean {
  const isLost = useQueries(
    (client) => active(client).some(({ state }) => isOffline(state.error)),
    false,
  );
  const isOnline = useSyncExternalStore(
    onNetwork,
    () => navigator.onLine,
    () => true,
  );
  return isLost || !isOnline;
}

"use client";

import { useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { useCallback, useEffect } from "react";
import { formatTime } from "@/lib/format";
import { useIsOffline, useUpdatedAt } from "@/lib/freshness";
import { Button } from "./ui";

const TRY_EVERY = 15_000;

/** فوق كل شاشة ما دام الاتصال مقطوعاً: ما تراه قديم، وما تكتبه باقٍ. يحاول وحده ويختفي حين يعود */
export function ConnectionBar() {
  const client = useQueryClient();
  const isOffline = useIsOffline();
  const at = useUpdatedAt();
  const retry = useCallback(() => client.refetchQueries({ type: "active" }), [client]);

  useEffect(() => {
    if (!isOffline) return;
    const timer = setInterval(retry, TRY_EVERY);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [isOffline, retry]);

  if (!isOffline) return null;
  return (
    <aside
      role="status"
      className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-x-4 bg-gold px-4 py-1.5 text-on-gold lg:px-6.5"
    >
      <span className="flex items-center gap-2.5">
        <WifiOff aria-hidden className="size-5 shrink-0" />
        <span>
          <b>انقطع الاتصال.</b> {at > 0 && `ما تراه من ${formatTime(at)}. `}لا تغلق الصفحة، فما
          كتبته باقٍ فيها.
        </span>
      </span>
      <Button variant="quiet" className="text-on-gold! hover:bg-black/10!" onClick={retry}>
        حاول الآن
      </Button>
    </aside>
  );
}

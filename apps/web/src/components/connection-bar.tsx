"use client";

import { useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { formatTime } from "@/lib/format";
import { useIsOffline, useUpdatedAt } from "@/lib/freshness";
import { Button } from "./ui";

/** فوق كل شاشة ما دام الاتصال مقطوعاً: ما تراه قديم، وما تكتبه باقٍ. يختفي وحده حين يعود */
export function ConnectionBar() {
  const client = useQueryClient();
  const isOffline = useIsOffline();
  const at = useUpdatedAt();
  const wasOffline = useRef(false);
  const retry = () => client.refetchQueries({ type: "active" });

  useEffect(() => {
    if (wasOffline.current && !isOffline) void client.refetchQueries({ type: "active" });
    wasOffline.current = isOffline;
  }, [isOffline, client]);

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

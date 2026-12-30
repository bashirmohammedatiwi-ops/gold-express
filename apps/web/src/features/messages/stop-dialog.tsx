"use client";

import { formatDate, normalizeIraqiMobile, STOPPERS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dialog, FormError, ListState, Notice, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";
import { messageStopsQuery } from "./queries";

/** يتصل ويقول: لا ترسلوا لي. يُكتب رقمه كاملاً، فلا يوقف أحد رقماً لا يعرفه */
export function StopDialog({ onClose }: { onClose: () => void }) {
  const [written, setWritten] = useState("");
  const phone = normalizeIraqiMobile(written);
  const query = useQuery({ ...messageStopsQuery(phone ?? ""), enabled: phone !== null });
  const save = useSave((stop: boolean) =>
    api("/messages/stops", { method: "POST", body: { phone, stop } }),
  );
  const [found] = query.data?.items ?? [];
  return (
    <Dialog
      title="رقم لا يريد رسائلنا"
      description="تتوقف عنه رسائل الشحنات والإعلانات. ورمز الدخول يصله إذا طلبه"
      onClose={onClose}
    >
      <div className="grid gap-4">
        <TextField
          label="الهاتف"
          type="tel"
          dir="ltr"
          autoFocus
          value={written}
          onChange={(event) => setWritten(event.target.value)}
          placeholder="07701234567"
        />
        {phone && (
          <>
            {query.data ? (
              <Notice tone={found ? "warn" : "neutral"}>
                {found
                  ? `أوقفها ${found.byName ?? STOPPERS[found.by]}، ${formatDate(found.at)}`
                  : "تصله رسائلنا الآن"}
              </Notice>
            ) : (
              <ListState query={query} empty={false} emptyText="" />
            )}
            <FormError error={save.error} />
            {query.data && (
              <Button
                variant={found ? "secondary" : "primary"}
                busy={save.isPending}
                onClick={() => save.mutate(!found)}
              >
                {found ? "أعد رسائلنا إليه" : "أوقف رسائلنا إليه"}
              </Button>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

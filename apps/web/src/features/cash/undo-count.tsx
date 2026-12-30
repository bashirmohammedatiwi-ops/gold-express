"use client";

import { type BoxCheck, UNDO_SECONDS } from "@dahab/shared";
import { useEffect, useState } from "react";
import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** ثوانٍ لمن ضغط قبل أن يراجع عدّه. الوقت يُحسب من ظهور الزر، فساعة جهازه لا تغيّره */
export function UndoCount({ check }: { check: BoxCheck }) {
  const { id: expectedUserId } = useMe();
  const [left, setLeft] = useState(UNDO_SECONDS);
  const undo = useSave(() =>
    api<BoxCheck>(`/box-checks/${check.id}/undo`, {
      expectedUserId,
      method: "POST",
      body: { note: null },
    }),
  );
  useEffect(() => {
    const timer = setInterval(() => setLeft((seconds) => seconds - 1), 1000);
    return () => clearInterval(timer);
  }, []);
  if (left <= 0 && !undo.isPending && !undo.error) return null;
  return (
    <>
      <Button variant="secondary" busy={undo.isPending} onClick={() => undo.mutate(undefined)}>
        تراجع
        {/* يقرأ القارئ الاسم وحده، ولا يعيده كل ثانية */}
        <span aria-hidden className="tabular-nums">
          {formatNumber(Math.max(left, 0))}
        </span>
      </Button>
      <FormError error={undo.error} />
    </>
  );
}

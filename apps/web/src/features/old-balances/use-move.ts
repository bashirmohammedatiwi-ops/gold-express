import type { OpeningMove } from "@dahab/shared";
import { useState } from "react";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** طلب تصحيح أو إضافة. رقمه يُصنع مع فتح النافذة، فضغطتان طلب واحد */
export function useMove(kind: "correction" | "shipment" | "office") {
  const [requestId] = useState(() => crypto.randomUUID());
  return useSave((fields: object) =>
    api<OpeningMove>("/opening-moves", { method: "POST", body: { ...fields, kind, requestId } }),
  );
}

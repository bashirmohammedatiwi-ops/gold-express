import {
  type FilterValues,
  isShipmentNumber,
  MOST_BULK,
  type ShipmentSelection,
  toLatinDigits,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, queryString } from "@/lib/api";
import { useMe } from "@/lib/queries";

export function parseNumbers(text: string) {
  const numbers = new Set<string>();
  const invalid: string[] = [];
  const duplicates: string[] = [];
  // لا نقصّ النص عند اللصق لئلا يتحول آخر جزء منه إلى رقم آخر.
  if (text.length > 12000)
    return { numbers: [], invalid, duplicates, error: "النص طويل جداً. الصق أرقام الشحنات فقط." };
  for (const raw of toLatinDigits(text).split(/[\s,،;؛]+/)) {
    if (!raw) continue;
    const number = raw.replace(/-r(\d+)$/, "-R$1");
    if (number.length > 40 || !isShipmentNumber(number)) invalid.push(raw);
    else if (numbers.has(number)) duplicates.push(number);
    else numbers.add(number);
  }
  const error =
    numbers.size > MOST_BULK
      ? `لديك ${numbers.size} رقم شحنة مختلفاً. افحص حتى ${MOST_BULK} في كل مرة.`
      : undefined;
  return { numbers: [...numbers], invalid, duplicates, error };
}

export function lookup(
  numbers: string[],
  filters: FilterValues,
  expectedUserId: string,
  signal: AbortSignal,
) {
  return api<ShipmentSelection>(`/shipments/selection${queryString(filters)}`, {
    method: "POST",
    body: { numbers, expectedUserId },
    signal,
  });
}

// تبقى الصفحة وترتيبها وعدّها كما هي. نتحقق مجدداً من الأرقام خارج المعروض
// عند تحديث القائمة، حتى لا تبقى شحنة خرجت من نطاق الموظف أو من الشروط.
export function usePasted(
  filters: FilterValues,
  scope: string,
  revision: number,
  ready: boolean,
  selected: ReadonlySet<string> | null,
  loaded: ReadonlySet<string>,
) {
  const me = useMe();
  const [batch, setBatch] = useState<{ numbers: string[]; revision: number }>();
  const outside = batch?.numbers.filter((n) => selected?.has(n) && !loaded.has(n)) ?? [];
  const check = outside.length > 0 && batch?.revision !== revision;
  const query = useQuery({
    queryKey: ["pasted-shipments", scope, filters, revision, batch?.numbers],
    queryFn: ({ signal }) => lookup(batch?.numbers ?? [], filters, me.id, signal),
    enabled: ready && check,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  });
  const pending = check && (!query.isSuccess || query.isFetching || query.isPaused);
  return {
    outside: check ? outside.filter((n) => query.data?.numbers.includes(n)) : outside,
    pending,
    failed: check && query.isError,
    retry: query.refetch,
    reset: () => setBatch(undefined),
    apply: (numbers: string[]) => setBatch({ numbers, revision }),
  };
}

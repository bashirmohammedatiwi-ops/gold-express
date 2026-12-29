"use client";

import { LABELS_BY_NUMBER, type OwnShipmentList } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { own } from "../api";
import { PrintLabels } from "./print-labels";

/** أرقام ما بقي بلا ملصق، حتى ما يتسع له ملف واحد */
async function unprintedNumbers(storeId: number | null): Promise<string[]> {
  const numbers: string[] = [];
  let cursor: number | null = null;
  do {
    const query = queryString({ place: "yours", mark: "unprinted", storeId, cursor });
    const page: OwnShipmentList = await own(`/shipments${query}`);
    numbers.push(...page.items.map(({ number }) => number));
    cursor = page.nextCursor;
  } while (cursor !== null && numbers.length < LABELS_BY_NUMBER);
  return numbers.slice(0, LABELS_BY_NUMBER);
}

/** يطبع كل ما بقي بلا ملصق مرة واحدة. ما زاد على ملف يبقى للضغطة التالية */
export function PrintWaiting({
  count,
  storeId,
  ...button
}: { count: number; storeId: number | null } & Pick<
  ComponentProps<typeof PrintLabels>,
  "variant" | "size"
>) {
  const numbers = useQuery({
    queryKey: ["orders", "unprinted", storeId, count],
    queryFn: () => unprintedNumbers(storeId),
  }).data;
  return (
    <PrintLabels {...button} numbers={numbers ?? []} disabled={!numbers?.length}>
      {count === 1
        ? "اطبع ملصقه"
        : `اطبع الملصقات (${formatNumber(Math.min(count, LABELS_BY_NUMBER))})`}
    </PrintLabels>
  );
}

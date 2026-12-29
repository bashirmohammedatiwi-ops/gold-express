import type { OwnGood, OwnStore } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { RARELY } from "@/lib/queries";
import { own } from "../api";

export const goodsQuery = queryOptions({
  queryKey: ["own-goods"],
  queryFn: () => own<OwnGood[]>("/goods"),
  staleTime: RARELY,
});
export const ownStoresQuery = queryOptions({
  queryKey: ["own-stores"],
  queryFn: () => own<OwnStore[]>("/stores"),
});

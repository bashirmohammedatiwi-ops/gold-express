"use client";

import { useSearchParams } from "next/navigation";
import { NewOrder, OrderLike } from "@/features/portal/orders/new-order";
import { SavedOrder } from "@/features/portal/orders/saved-order";

export default function NewOrderPage() {
  const params = useSearchParams();
  const saved = params.get("saved");
  const like = params.get("like");
  if (saved) return <SavedOrder number={saved} />;
  return like ? <OrderLike number={like} /> : <NewOrder />;
}

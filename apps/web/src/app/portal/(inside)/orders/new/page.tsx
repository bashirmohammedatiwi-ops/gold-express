"use client";

import { useSearchParams } from "next/navigation";
import { NewOrder } from "@/features/portal/orders/new-order";
import { SavedOrder } from "@/features/portal/orders/saved-order";

export default function NewOrderPage() {
  const saved = useSearchParams().get("saved");
  return saved ? <SavedOrder number={saved} /> : <NewOrder />;
}

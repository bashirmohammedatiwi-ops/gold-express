import { notFound } from "next/navigation";
import { MoneyPlacePage } from "@/features/portal/money/money-place";

const PLACES = ["waiting", "reserved", "held"] as const;

export default async function Page({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const found = PLACES.find((one) => one === place);
  return found ? <MoneyPlacePage place={found} /> : notFound();
}

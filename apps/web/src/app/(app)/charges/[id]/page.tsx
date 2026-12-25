"use client";

import { useParams } from "next/navigation";
import { ChargeWork } from "@/features/charges/charge-work";

export default function ChargePage() {
  return <ChargeWork id={Number(useParams<{ id: string }>().id)} />;
}

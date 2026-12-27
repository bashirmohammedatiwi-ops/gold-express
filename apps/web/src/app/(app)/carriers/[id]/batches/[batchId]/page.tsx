"use client";

import { useParams } from "next/navigation";
import { CarrierBatchView } from "@/features/carriers/carrier-batch";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierBatchPage() {
  const batchId = Number(useParams<{ batchId: string }>().batchId);
  return <WithCarrier>{(carrier) => <CarrierBatchView {...{ carrier, batchId }} />}</WithCarrier>;
}

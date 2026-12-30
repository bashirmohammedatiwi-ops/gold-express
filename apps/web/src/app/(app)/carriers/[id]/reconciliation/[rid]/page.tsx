"use client";

import { useParams } from "next/navigation";
import { CarrierReconciliation } from "@/features/carriers/carrier-reconciliation";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierReconciliationPage() {
  const id = Number(useParams<{ rid: string }>().rid);
  return (
    <WithCarrier>{(carrier) => <CarrierReconciliation carrier={carrier} id={id} />}</WithCarrier>
  );
}

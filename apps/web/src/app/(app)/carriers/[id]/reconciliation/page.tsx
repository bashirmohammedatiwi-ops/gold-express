"use client";

import { CarrierReconciliations } from "@/features/carriers/carrier-reconciliation";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierReconciliationsPage() {
  return <WithCarrier>{(carrier) => <CarrierReconciliations carrier={carrier} />}</WithCarrier>;
}

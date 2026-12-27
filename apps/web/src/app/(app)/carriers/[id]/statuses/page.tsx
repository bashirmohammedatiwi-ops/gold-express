"use client";

import { CarrierStatusesView } from "@/features/carriers/carrier-statuses";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierStatusesViewPage() {
  return <WithCarrier>{(carrier) => <CarrierStatusesView carrier={carrier} />}</WithCarrier>;
}

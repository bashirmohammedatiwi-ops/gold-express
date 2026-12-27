"use client";

import { CarrierFileView } from "@/features/carriers/carrier-file";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierFileViewPage() {
  return <WithCarrier>{(carrier) => <CarrierFileView carrier={carrier} />}</WithCarrier>;
}

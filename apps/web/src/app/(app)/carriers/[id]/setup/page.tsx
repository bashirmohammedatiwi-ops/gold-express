"use client";

import { CarrierSetup } from "@/features/carriers/carrier-setup";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierSetupPage() {
  return <WithCarrier>{(carrier) => <CarrierSetup carrier={carrier} />}</WithCarrier>;
}

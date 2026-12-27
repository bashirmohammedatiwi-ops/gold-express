"use client";

import { CarrierAccount } from "@/features/carriers/carrier-account";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierAccountPage() {
  return <WithCarrier>{(carrier) => <CarrierAccount carrier={carrier} />}</WithCarrier>;
}

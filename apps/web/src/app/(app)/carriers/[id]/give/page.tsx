"use client";

import { CarrierGive } from "@/features/carriers/carrier-give";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierGivePage() {
  return <WithCarrier>{(carrier) => <CarrierGive carrier={carrier} />}</WithCarrier>;
}

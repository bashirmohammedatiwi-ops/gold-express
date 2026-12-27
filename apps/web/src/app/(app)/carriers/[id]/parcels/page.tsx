"use client";

import { CarrierParcels } from "@/features/carriers/carrier-parcels";
import { WithCarrier } from "@/features/carriers/with-carrier";

export default function CarrierParcelsPage() {
  return <WithCarrier>{(carrier) => <CarrierParcels carrier={carrier} />}</WithCarrier>;
}

import { CarrierParcelPage } from "@/features/carrier-portal/parcels/parcel-page";

export default async function Page({ params }: { params: Promise<{ number: string }> }) {
  return <CarrierParcelPage number={(await params).number} />;
}

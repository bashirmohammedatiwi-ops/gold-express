import { EditOrder } from "@/features/portal/orders/edit-order";

export default async function Page({ params }: { params: Promise<{ number: string }> }) {
  return <EditOrder number={(await params).number} />;
}

import { OneTicket } from "@/features/portal/help/one-ticket";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OneTicket id={Number((await params).id)} />;
}

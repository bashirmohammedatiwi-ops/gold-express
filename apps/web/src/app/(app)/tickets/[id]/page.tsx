"use client";

import { useParams } from "next/navigation";
import { TicketPage } from "@/features/tickets/ticket-page";

export default function OneTicketPage() {
  return <TicketPage id={Number(useParams<{ id: string }>().id)} />;
}

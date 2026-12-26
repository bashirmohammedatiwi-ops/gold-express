import type { Metadata } from "next";
import { StatusPage } from "@/features/developers/status-page";

export const metadata: Metadata = { title: { absolute: "API status · Dahab Express" } };

export default function Page() {
  return <StatusPage language="en" />;
}

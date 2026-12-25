"use client";

import { useParams } from "next/navigation";
import { CaseWork } from "@/features/cases/case-work";

export default function CasePage() {
  return <CaseWork id={Number(useParams<{ id: string }>().id)} />;
}

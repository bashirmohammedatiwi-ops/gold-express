"use client";

import { useParams } from "next/navigation";
import { GoodsPage } from "@/features/company-goods/goods-page";

export default function CompanyGoodsFilePage() {
  return <GoodsPage id={Number(useParams<{ id: string }>().id)} />;
}

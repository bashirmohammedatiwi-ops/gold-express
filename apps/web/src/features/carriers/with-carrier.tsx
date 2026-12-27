"use client";

import type { CarrierFile } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { carrierQuery } from "@/lib/carrier-queries";

/** ملف الشركة التي في العنوان. كل شاشاتها تبدأ به */
export function WithCarrier({ children }: { children: (carrier: CarrierFile) => ReactNode }) {
  const id = Number(useParams<{ id: string }>().id);
  const query = useQuery(carrierQuery(id));
  if (query.data) return children(query.data);
  return (
    <Page title="شركة توصيل" back={{ href: "/carriers", label: "رجوع إلى الشركات" }}>
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    </Page>
  );
}

export const backToFile = ({ id, name }: Pick<CarrierFile, "id" | "name">) => ({
  href: `/carriers/${id}`,
  label: `رجوع إلى ${name}`,
});

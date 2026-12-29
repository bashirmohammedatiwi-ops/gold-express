"use client";

import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, Panel } from "@/components/ui";
import { ManifestItems } from "@/features/manifests/manifest-items";
import { formatMoment } from "@/lib/format";
import { manifestQuery } from "@/lib/work-queries";

const BACK = { href: "/manifests", label: "رجوع إلى منفيست التوصيل" };

export default function ManifestPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const query = useQuery(manifestQuery(id));
  const { data: manifest } = query;
  if (!manifest) {
    return (
      <Page title={`كشف توزيع ${id}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { courierId, courierName, branchName, leftAt } = manifest;
  return (
    <Page
      title={`كشف توزيع ${id}`}
      back={BACK}
      description={`${courierName}، ${branchName}، ${leftAt ? `خرج ${formatMoment(leftAt)}` : "لم يوافق عليه بعد، وقد يزيد"}`}
      actions={<ButtonLink href={`/manifests?courierId=${courierId}`}>كل خروجه</ButtonLink>}
      download={{ name: "manifest", filters: { id }, hasPhones: true }}
    >
      <ManifestItems manifest={manifest} />
    </Page>
  );
}

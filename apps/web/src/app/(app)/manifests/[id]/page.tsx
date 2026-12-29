"use client";

import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, Panel } from "@/components/ui";
import { ManifestItems } from "@/features/manifests/manifest-items";
import { useManifestScope, validId } from "@/features/manifests/use-manifest-scope";
import { formatMoment } from "@/lib/format";
import { manifestQuery } from "@/lib/work-queries";

const BACK = { href: "/manifests", label: "رجوع إلى منفيست التوصيل" };

export default function ManifestPage({ params }: { params: Promise<{ id: string }> }) {
  const raw = use(params).id;
  const { me, scope, allowed } = useManifestScope();
  const id = validId(raw) ? Number(raw) : 0;
  const base = manifestQuery(id);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: allowed && id > 0,
    retry: false,
    refetchOnMount: "always",
  });
  const manifest =
    query.isSuccess && !query.isPlaceholderData && query.isFetchedAfterMount && !query.isPaused
      ? query.data
      : undefined;
  if (
    !allowed ||
    !id ||
    (manifest &&
      (manifest.id !== id || (me.scope === "branch" && me.branchId !== manifest.branchId)))
  ) {
    return (
      <Page title="كشف توزيع" back={BACK}>
        <Panel className="p-4">
          <p role="alert">{!id ? "رقم الكشف غير صالح." : "الكشف غير متاح في نطاق عملك."}</p>
        </Panel>
      </Page>
    );
  }
  if (!manifest) {
    return (
      <Page title={`كشف توزيع ${id}`} back={BACK}>
        <Panel>
          {query.isPaused ? (
            <p role="status" className="p-4">
              بانتظار الاتصال لتحديث الكشف.
            </p>
          ) : (
            <ListState
              query={{ isPending: !query.isError, error: query.error, refetch: query.refetch }}
              empty={false}
              emptyText=""
            />
          )}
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
      actions={
        <ButtonLink prefetch={false} href={`/manifests?courierId=${courierId}`}>
          كل خروجه
        </ButtonLink>
      }
      download={{ name: "manifest", filters: { id }, hasPhones: true }}
    >
      <ManifestItems key={`${scope}:${id}`} manifest={manifest} />
    </Page>
  );
}

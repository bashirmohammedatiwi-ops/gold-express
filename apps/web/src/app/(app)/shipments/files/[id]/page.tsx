"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { ColumnsButton, UploadFile } from "@/features/uploads/upload-file";
import { uploadQuery, useUploadScope } from "@/lib/upload-queries";

export default function ShipmentFilePage() {
  const id = Number(useParams<{ id: string }>().id);
  const scope = useUploadScope();
  const options = uploadQuery(id);
  const query = useQuery({ ...options, queryKey: [...options.queryKey, scope] });
  const upload = query.data;
  return (
    <Page
      title={upload?.name ?? "ملف شحنات"}
      description={upload && [upload.merchantName, upload.storeName].filter(Boolean).join("، ")}
      back={{ href: "/shipments/files", label: "رجوع إلى الملفات" }}
      actions={upload && <ColumnsButton upload={upload} />}
      {...(upload && { download: { name: "shipment-upload", filters: { id } } })}
    >
      {upload ? (
        <UploadFile key={JSON.stringify([scope, id])} upload={upload} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

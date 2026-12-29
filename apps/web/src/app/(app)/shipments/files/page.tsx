"use client";

import { Page } from "@/components/page";
import { UploadLog } from "@/features/uploads/upload-log";
import { UploadPanel } from "@/features/uploads/upload-panel";
import { useFilters } from "@/lib/filters";

export default function ShipmentFilesPage() {
  const [filters] = useFilters("branchId", "merchantId");
  return (
    <Page
      title="شحنات من ملف"
      description="ملف التاجر يصير شحنات بعد أن تراه"
      download={{ name: "shipment-uploads", filters }}
    >
      <UploadPanel />
      <UploadLog {...filters} />
    </Page>
  );
}

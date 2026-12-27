"use client";

import type { CarrierFile } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { StepsLine } from "@/components/steps-line";
import { Headline, ListState, Notice, Panel } from "@/components/ui";
import { carrierWorkQuery } from "@/lib/carrier-queries";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { CarrierOpenBatch } from "./carrier-open-batch";
import { CarrierScan } from "./carrier-scan";
import { CarrierShelf } from "./carrier-shelf";
import { backToFile } from "./with-carrier";

/** عامل المخزن ومندوب الشركة أمامه. العهدة لنا حتى تؤكد الشركة العدد، والرأس يقول من يحملها الآن */
export function CarrierGive({ carrier }: { carrier: CarrierFile }) {
  const { branchId, branchName } = useMe();
  if (branchId === null) {
    return (
      <Page title={`سلّم ${carrier.name}`} back={backToFile(carrier)}>
        <Notice tone="neutral">المخزن هو من يسلّمها، من حساب موظف الفرع.</Notice>
      </Page>
    );
  }
  return <Giving {...{ carrier, branchId, branchName: branchName ?? "" }} />;
}

function Giving({
  carrier,
  branchId,
  branchName,
}: {
  carrier: CarrierFile;
  branchId: number;
  branchName: string;
}) {
  const query = useQuery(carrierWorkQuery(carrier.id, branchId));
  const work = query.data;
  const scanned = work?.open?.parcels.length ?? 0;
  const ready = work?.readyCount ?? 0;
  return (
    <Page
      title={`سلّم ${carrier.name}`}
      description={`مندوبها أمامك، ${branchName}`}
      back={backToFile(carrier)}
      {...(work?.open && {
        download: {
          name: "carrier-batch",
          filters: { id: work.open.id },
          label: "اطبع القائمة",
        },
      })}
      header={
        <>
          <Headline
            value={formatNumber(scanned)}
            label="مُسحت"
            figures={[{ label: "بقيت على الرف", value: formatNumber(ready) }]}
          />
          <StepsLine
            label="من يحمل العهدة"
            steps={[
              { label: "مسحنا", note: formatNumber(scanned), state: "now" },
              { label: "تؤكد الشركة العدد", note: "تبقى بعهدتنا", state: "next" },
              { label: "صارت بعهدتها", state: "next" },
            ]}
          />
        </>
      }
    >
      {work ? (
        <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
          <div className="flex min-w-0 flex-col gap-5">
            <CarrierScan id={carrier.id} branchId={branchId} />
            {work.open && work.open.parcels.length > 0 && <CarrierOpenBatch batch={work.open} />}
          </div>
          <CarrierShelf id={carrier.id} work={work} />
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

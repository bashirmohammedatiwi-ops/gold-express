"use client";

import type { CarrierFile, CarrierStatuses } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { Button, FormError, ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { api } from "@/lib/api";
import { carrierStatusesQuery } from "@/lib/carrier-queries";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { saidText } from "./carrier-words";
import { backToFile } from "./with-carrier";

/** شركة تعمل من بوابتها: لا رموز لها، وقد تسجل ما لا يمكن أن يحدث */
export function PortalSayings({ carrier }: { carrier: CarrierFile }) {
  const query = useQuery(carrierStatusesQuery(carrier.id));
  const refused = query.data?.refused ?? [];
  return (
    <Page
      title="أخبار لم تُطبَّق"
      description={`ما سجلته ${carrier.name} في بوابتها ولا يمكن أن يحدث`}
      back={backToFile(carrier)}
    >
      {refused.length > 0 ? (
        <Refused refused={refused} carrier={carrier} />
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="كل ما سجلته الشركة طُبّق." />
        </Panel>
      )}
    </Page>
  );
}

/** ما لا يُطبَّق: تُسأل عنه الشركة، ثم يُخفى */
export function Refused({
  refused,
  carrier,
}: {
  refused: CarrierStatuses["refused"];
  carrier: CarrierFile;
}) {
  const seen = useSave((id: number) => api(`/carrier-updates/${id}/seen`, { method: "POST" }));
  return (
    <Panel id="refused">
      <PanelTitle>قالت ما لا يمكن أن يحدث</PanelTitle>
      <Rows>
        {refused.map(({ id, number, code, saidAt, problem }) => (
          <Row
            key={id}
            title={`${number}: ${saidText(carrier.link, code)}`}
            detail={`${problem}، ${formatMoment(saidAt)}`}
            aside={
              carrier.can.follow && (
                <Button
                  variant="secondary"
                  busy={seen.isPending && seen.variables === id}
                  onClick={() => seen.mutate(id)}
                >
                  سألتها، أخفها
                </Button>
              )
            }
          />
        ))}
      </Rows>
      <FormError error={seen.error} />
    </Panel>
  );
}

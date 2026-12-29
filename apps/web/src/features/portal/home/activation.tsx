"use client";

import type { OwnActivation, OwnActivationPage } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Hourglass, PenLine, Phone } from "lucide-react";
import { useEffect } from "react";
import { Callout, ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";
import { memberMeQuery } from "../queries";

/** حساب ينتظر موافقة الإدارة: ما بقي، وما يستطيعه من الآن */
export function ActivationSteps() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["own-activation"],
    queryFn: () => own<OwnActivationPage>("/activation"),
    ...LIVE,
  });
  const isOpenNow = query.data?.now === null;
  // وافقت الإدارة وهو أمام الشاشة، فتُفتح أقسامه كلها
  useEffect(() => {
    if (isOpenNow) void client.invalidateQueries({ queryKey: memberMeQuery.queryKey });
  }, [client, isOpenNow]);
  return (
    <>
      <Callout
        icon={Hourglass}
        title="حسابك ينتظر موافقة الإدارة"
        detail="أضف طلباتك من الآن. طلب المال يُفتح بعد أن نتصل بك."
      />
      <Panel>
        <PanelTitle>ما بقي</PanelTitle>
        {query.data?.now ? (
          <Steps at={query.data.now} />
        ) : (
          <ListState query={query} empty={false} emptyText="" />
        )}
      </Panel>
    </>
  );
}

const DONE = <Check aria-hidden className="size-5 text-good" />;

const Steps = ({ at }: { at: OwnActivation }) => (
  <Rows>
    {at.linkedAt && <Row mark={DONE} title="ربطت هاتفك" detail={formatMoment(at.linkedAt)} />}
    {at.signedAt ? (
      <Row
        mark={DONE}
        title="وقّعت الورقة"
        detail={`${formatMoment(at.signedAt)}، ${at.branchName}`}
      />
    ) : (
      <Row
        mark={<PenLine aria-hidden className="size-5 text-gold-text" />}
        title={`وقّع الورقة في ${at.branchName}`}
        detail="يصورها الموظف ويرسلها إلى الإدارة"
      />
    )}
    <Row
      mark={<Phone aria-hidden className="size-5 text-gold-text" />}
      title="نتصل بك"
      detail={`على الرقم المنتهي بـ${at.callTail}`}
    />
  </Rows>
);

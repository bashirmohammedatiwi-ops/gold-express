"use client";

import {
  COMMISSION_STATE_LABELS,
  type CommissionMonth,
  type CommissionState,
  type CommissionTerms,
  can,
  commissionText,
  type PartnerCommission,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { NoteDialog } from "@/components/note-dialog";
import {
  Badge,
  Button,
  ListState,
  More,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Table,
  type Tone,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatMoney, formatMonth, formatNumber } from "@/lib/format";
import { partnerCommissionsQuery, useMe } from "@/lib/queries";
import { CommissionDialog } from "./commission-dialog";

const TONES: Record<CommissionState, Tone> = {
  waiting: "warn",
  upcoming: "neutral",
  active: "good",
  ended: "neutral",
  refused: "neutral",
};
const NOW: readonly CommissionState[] = ["waiting", "upcoming", "active"];

/** نصيب الشريك من أجورنا: السارية وما ينتظر، ثم ما كسبه شهراً شهراً */
export function PartnerCommissionPanel({ partnerId }: { partnerId: number }) {
  const manages = can(useMe(), "partners.write");
  const query = useQuery(partnerCommissionsQuery(partnerId));
  const [adding, setAdding] = useState(false);
  const { items = [], months = [] } = query.data ?? {};
  const current = items.filter(({ state }) => NOW.includes(state));
  const past = items.filter(({ state }) => !NOW.includes(state));
  const has = (state: CommissionState) => current.some((one) => one.state === state);
  if (query.data && items.length === 0 && !manages) return null;
  return (
    <Panel waiting={current.some(({ state, isMine }) => state === "waiting" && !isMine)}>
      <PanelTitle
        aside={
          manages &&
          query.data &&
          !has("waiting") && (
            <Button variant="secondary" onClick={() => setAdding(true)}>
              {current.length > 0 ? "غيّر عمولته" : "أعطه عمولة"}
            </Button>
          )
        }
      >
        عمولة الشريك
      </PanelTitle>
      <ListState
        query={query}
        empty={current.length === 0}
        emptyText="لا نصيب له من أجورنا الآن. يدفع تجاره أجرتهم كأي تاجر، وكلها لنا."
      />
      {current.length > 0 && (
        <Rows>
          {current.map((one) => (
            <CommissionRow key={one.id} partnerId={partnerId} commission={one} manages={manages} />
          ))}
        </Rows>
      )}
      {(months.length > 0 || past.length > 0) && (
        <div className="grid gap-2 px-5 pb-5">
          {months.length > 0 && (
            <More label="ما كسبه شهراً شهراً">
              <div>
                <DownloadButton
                  name="partner-commissions"
                  filters={{ id: partnerId }}
                  label="نزّل العمولة"
                />
              </div>
              <CommissionMonths months={months} />
            </More>
          )}
          {past.length > 0 && (
            <More label="ما سبقها">
              <Rows>
                {past.map((one) => (
                  <CommissionRow key={one.id} partnerId={partnerId} commission={one} />
                ))}
              </Rows>
            </More>
          )}
        </div>
      )}
      {adding && (
        <CommissionDialog
          partnerId={partnerId}
          replaces={current.length > 0}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

export const CommissionMonths = ({ months }: { months: CommissionMonth[] }) => (
  <Table head={["الشهر", "شحنات سُلّمت", "العمولة"]}>
    {months.map(({ month, shipments, amount }) => (
      <tr key={month}>
        <td>{formatMonth(month)}</td>
        <td>{formatNumber(shipments)}</td>
        <td className="font-semibold">{formatMoney(amount)}</td>
      </tr>
    ))}
  </Table>
);

/** متى تسري، بجملة واحدة */
export function commissionTime({ state, startsAt, endsAt }: CommissionTerms): string {
  if (startsAt === null) return "تبدأ مع الموافقة";
  if (state === "waiting" || state === "upcoming") return `تبدأ ${formatMoment(startsAt)}`;
  const since = `منذ ${formatMoment(startsAt)}`;
  return endsAt === null ? since : `${since} حتى ${formatMoment(endsAt)}`;
}

function CommissionRow({
  partnerId,
  commission,
  manages = false,
}: {
  partnerId: number;
  commission: PartnerCommission;
  manages?: boolean;
}) {
  const { way, value, state, isMine, reason, decisionNote, preparedByName, decidedByName } =
    commission;
  const [asked, setAsked] = useState<"approve" | "refuse" | "end">();
  const close = () => setAsked(undefined);
  const path = `/merchants/${partnerId}/partner`;
  const text = commissionText(way, value);
  const people = [`أعدّها ${preparedByName}`, decidedByName && `وقررها ${decidedByName}`];
  return (
    <>
      <Row
        title={
          <>
            {text} <Badge tone={TONES[state]}>{COMMISSION_STATE_LABELS[state]}</Badge>
          </>
        }
        detail={[
          commissionTime(commission),
          reason,
          decisionNote,
          people.filter(Boolean).join("، "),
        ]
          .filter(Boolean)
          .join(" · ")}
        asideBelow
        aside={
          manages && (
            <span className="flex flex-wrap gap-2">
              {state === "waiting" && !isMine && (
                <Button onClick={() => setAsked("approve")}>وافق عليها</Button>
              )}
              {state === "waiting" && (
                <Button variant="secondary" onClick={() => setAsked("refuse")}>
                  {isMine ? "اسحبها" : "ارفضها"}
                </Button>
              )}
              {state === "active" && (
                <Button variant="secondary" onClick={() => setAsked("end")}>
                  أوقفها
                </Button>
              )}
            </span>
          )
        }
      />
      {(asked === "approve" || asked === "refuse") && (
        <DecisionDialog
          path={`${path}/commissions/${commission.id}/decision`}
          subject="عمولة الشريك"
          description={`${text}. ${reason}`}
          effect="تسري على ما يُنشأ بعد بدايتها. ما سبقها يبقى على ما كان"
          approve={asked === "approve"}
          onClose={close}
        />
      )}
      {asked === "end" && (
        <NoteDialog
          path={`${path}/commission-end`}
          title="إيقاف عمولة الشريك"
          description="ما أُنشئ قبل الآن يبقى له نصيبه منه. وما كان سيبدأ لاحقاً لا يبدأ"
          label="لماذا؟"
          action="أوقفها الآن"
          onClose={close}
        />
      )}
    </>
  );
}

"use client";

import { can, JOBS, type MerchantFile, type MerchantMember } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Badge, Button, ListState, Panel, PanelTitle, Table, type Tone } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment } from "@/lib/format";
import { merchantTeamQuery, useMe } from "@/lib/queries";

/** من يعمل بلا شارة */
const STATES: Partial<Record<MerchantMember["state"], [Tone, string]>> = {
  invited: ["warn", "لم يدخل بعد"],
  invite_ended: ["neutral", "انتهت دعوته"],
  stopped: ["bad", "موقوف"],
};
const STOPPED_BY: Record<NonNullable<MerchantMember["stopReason"]>, string> = {
  team: "أوقفه التاجر",
  support: "أوقفناه بطلب التاجر",
  idle: "لم يدخل 60 يوماً",
};

/** من يعمل بحساب التاجر. يديرهم هو من تطبيقه، ونحن نطّلع ونوقف إذا طلب */
export function TeamPanel({ merchant }: { merchant: MerchantFile }) {
  const mayStop = can(useMe(), "merchant_teams.stop");
  const query = useQuery(merchantTeamQuery(merchant.id));
  const [stopping, setStopping] = useState<MerchantMember>();
  const [opening, setOpening] = useState<MerchantMember>();
  const members = query.data ?? [];
  const hasStates = members.some(({ state, codesBlocked }) => STATES[state] || codesBlocked);
  return (
    <Panel>
      <PanelTitle
        aside={
          <DownloadButton name="merchant-team" filters={{ id: merchant.id }} label="نزّل الفريق" />
        }
      >
        من يعمل بحسابه
      </PanelTitle>
      {members.length > 0 && (
        <Table
          head={["الاسم", "العمل", "المتاجر", "آخر دخول", ...(hasStates ? ["الحالة"] : []), ""]}
        >
          {members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              hasStates={hasStates}
              onStop={
                mayStop && member.job !== "owner" && member.state !== "stopped"
                  ? () => setStopping(member)
                  : undefined
              }
              onOpenCodes={mayStop && member.codesBlocked ? () => setOpening(member) : undefined}
            />
          ))}
        </Table>
      )}
      <ListState query={query} empty={members.length === 0} emptyText="لا حساب لهذا التاجر." />
      {stopping && (
        <NoteDialog
          path={`/merchants/${merchant.id}/team/${stopping.id}/stop`}
          title={`إيقاف ${stopping.fullName}`}
          description="يخرج من كل أجهزته الآن، ويعيده صاحب الحساب وحده من تطبيقه."
          label="كيف تأكدت أن الطالب صاحب الحساب؟"
          action="أوقفه الآن"
          onClose={() => setStopping(undefined)}
        />
      )}
      {opening && (
        <NoteDialog
          path={`/merchants/${merchant.id}/team/${opening.id}/codes`}
          title={`فتح رموز ${opening.fullName}`}
          description="وصل رقمه حد اليوم من الرموز. بعد الفتح يطلب رمزاً جديداً من هاتفه، ولا يقرؤه لأحد."
          label="كيف تأكدت أنه صاحب الرقم؟"
          action="افتح الرموز"
          onClose={() => setOpening(undefined)}
        />
      )}
    </Panel>
  );
}

function MemberRow({
  member,
  hasStates,
  onStop,
  onOpenCodes,
}: {
  member: MerchantMember;
  hasStates: boolean;
  onStop: (() => void) | undefined;
  onOpenCodes: (() => void) | undefined;
}) {
  const state = STATES[member.state];
  return (
    <tr>
      <td>
        <span className="block font-semibold">{member.fullName}</span>
        <bdi dir="ltr" className="text-xs text-muted tabular-nums">
          {member.phone}
        </bdi>
      </td>
      <td>{JOBS[member.job].label}</td>
      <td>
        {member.allStores
          ? "كل المتاجر"
          : member.stores.map(({ name }) => name).join("، ") || "بلا متجر"}
      </td>
      <td className="text-xs text-muted">
        {member.lastSeenAt ? formatMoment(member.lastSeenAt) : "لم يدخل بعد"}
      </td>
      {hasStates && (
        <td className="empty:hidden md:empty:table-cell">
          {state && <Badge tone={state[0]}>{state[1]}</Badge>}
          {member.stopReason && (
            <span className="block text-xs text-muted">{STOPPED_BY[member.stopReason]}</span>
          )}
          {member.codesBlocked && (
            <span className="block text-xs text-bad">توقفت عنه الرموز اليوم</span>
          )}
        </td>
      )}
      <td className="text-end">
        {onOpenCodes && (
          <Button variant="quiet" onClick={onOpenCodes}>
            افتح الرموز
          </Button>
        )}
        {onStop && (
          <Button variant="quiet" aria-label={`إيقاف ${member.fullName}`} onClick={onStop}>
            إيقاف
          </Button>
        )}
      </td>
    </tr>
  );
}

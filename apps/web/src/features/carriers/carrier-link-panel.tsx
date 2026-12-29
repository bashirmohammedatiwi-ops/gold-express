"use client";

import { type CarrierFile, type CarrierLink, counted } from "@dahab/shared";
import { Plug, ShieldCheck, UsersRound } from "lucide-react";
import { ButtonLink, IconTile, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatMoment, formatNumber, pastDay } from "@/lib/format";
import { linkBadge } from "./carrier-words";

/** بلا نظام: لا «يعمل» ولا «لا يعمل» */
const HOW_LINKED: Partial<Record<CarrierLink, string>> = {
  manual: "بلا نظام",
  portal: "تعمل من بوابتها",
};
export function LinkPanel({ carrier }: { carrier: CarrierFile }) {
  const { id, heardAt, check, link, portalUsers } = carrier;
  const { text, tone } = linkBadge(carrier);
  const heard = heardAt ? `آخر خبر ${formatMoment(heardAt)}` : "لم يصل منها خبر بعد";
  return (
    <Panel>
      <PanelTitle>الربط</PanelTitle>
      <Rows>
        <Row
          mark={<IconTile icon={Plug} tone={tone === "bad" ? "bad" : "brand"} />}
          title={HOW_LINKED[link] ?? (text === "يعمل" ? "نظامها يعمل" : text)}
          detail={link === "manual" ? "نسجل ما تخبرنا به" : heard}
          aside={
            (link === "api" || link === "theirs") && (
              <ButtonLink href={`/carriers/${id}/statuses`}>الحالات</ButtonLink>
            )
          }
        />
        {(link === "portal" || portalUsers > 0) && (
          <Row
            mark={<IconTile icon={UsersRound} tone={portalUsers > 0 ? "brand" : "warn"} />}
            title={
              portalUsers > 0
                ? `${counted(portalUsers, "user")} في بوابتها`
                : "لا أحد يدخل بوابتها بعد"
            }
            aside={
              carrier.can.manage && (
                <ButtonLink href={`/carriers/${id}/setup#users`}>
                  {portalUsers > 0 ? "افتحهم" : "أضف مديرها"}
                </ButtonLink>
              )
            }
          />
        )}
        {check && (
          <Row
            mark={
              <IconTile icon={ShieldCheck} tone={check.differences.length > 0 ? "warn" : "brand"} />
            }
            title={`فحص ${pastDay(check.day)}`}
            detail={[
              check.matched !== null && `${formatNumber(check.matched)} تطابق`,
              `${formatNumber(check.differences.length)} تختلف`,
            ]
              .filter(Boolean)
              .join("، و")}
          />
        )}
      </Rows>
      {check && check.differences.length > 0 && (
        <ul className="mx-5 mb-4 flex flex-col gap-1 text-xs">
          {check.differences.map(({ number, ours, theirs }) => (
            <li key={number}>
              <b className="tabular-nums">{number}</b>: عندنا {ours}، وعندها {theirs}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

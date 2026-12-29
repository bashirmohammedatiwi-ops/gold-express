"use client";

import {
  can,
  type MerchantFile,
  PARTNER_LINK_LABELS,
  PARTNER_PAY_LABELS,
  type PartnerLink,
  type PartnerLinkStatus,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Facts } from "@/components/facts";
import {
  Badge,
  Button,
  ListState,
  LoadMore,
  More,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Table,
  type Tone,
} from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { formatMoment, formatNumber } from "@/lib/format";
import { partnerLinksQuery, partnerQuery, useMe } from "@/lib/queries";
import { PartnerCommissionPanel } from "./partner-commission";
import { PartnerDialog } from "./partner-dialog";

const TONES: Record<PartnerLinkStatus, Tone> = {
  waiting: "warn",
  active: "good",
  refused: "neutral",
  ended: "neutral",
};

/** حساب منصة يعمل نظامها باسم تجارها. أغلب التجار ليسوا كذلك، فلا يظهر إلا لمن يفتحه */
export function PartnerPanel({ merchant }: { merchant: MerchantFile }) {
  const manages = can(useMe(), "partners.write");
  const partner = useQuery(partnerQuery(merchant.id)).data?.partner;
  const [editing, setEditing] = useState(false);
  if (partner === undefined || (partner === null && !manages)) return null;
  const dialog = editing && (
    <PartnerDialog merchant={merchant} partner={partner} onClose={() => setEditing(false)} />
  );
  if (partner === null) {
    return (
      <Panel>
        <Rows>
          <Row
            title="منصة فيها تجار كثيرون؟"
            detail="اجعل حسابها شريكاً، فيفتح نظامها حسابات تجارها ويرسل شحناتهم بمفتاح واحد"
            aside={
              <Button variant="secondary" onClick={() => setEditing(true)}>
                اجعله شريكاً
              </Button>
            }
          />
        </Rows>
        {dialog}
      </Panel>
    );
  }
  return (
    <>
      <Panel>
        <PanelTitle
          aside={
            manages && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                تعديل الاتفاق
              </Button>
            )
          }
        >
          شريك استراتيجي
        </PanelTitle>
        <Facts
          items={[
            [
              "الحالة",
              <Badge key="state" tone={partner.isActive ? "good" : "bad"}>
                {partner.isActive ? "يعمل" : "متوقف، ولا يعمل نظامه باسم تجاره"}
              </Badge>,
            ],
            ["مال من يفتح حساباتهم", PARTNER_PAY_LABELS[partner.pays]],
            ["تجار يعمل باسمهم", formatNumber(partner.merchants)],
            ["ينتظرون موافقة أصحابهم", formatNumber(partner.waiting)],
            ["حد طلبات نظامه في الدقيقة", formatNumber(partner.requestsPerMinute)],
          ]}
        />
        <div className="px-5 pb-5">
          <More label="تجاره">
            <PartnerMerchants partnerId={merchant.id} />
          </More>
        </div>
        {dialog}
      </Panel>
      <PartnerCommissionPanel partnerId={merchant.id} />
    </>
  );
}

function PartnerMerchants({ partnerId }: { partnerId: number }) {
  const query = useInfiniteQuery(partnerLinksQuery(partnerId));
  const links = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <div>
        <DownloadButton name="partner-merchants" filters={{ id: partnerId }} />
      </div>
      {links.length > 0 && (
        <Table head={["التاجر", "رقمه عند الشريك", "يستلم ماله", "منذ", "الحالة"]}>
          {links.map((link) => (
            <LinkRow key={link.id} link={link} />
          ))}
        </Table>
      )}
      <ListState query={query} empty={links.length === 0} emptyText="لم يضف نظامه تاجراً بعد." />
      <LoadMore query={query} />
    </>
  );
}

const LinkRow = ({ link }: { link: PartnerLink }) => (
  <tr>
    <td>
      <span className="block font-semibold">{link.name}</span>
      {!link.isOpened && <span className="text-xs text-muted">له حساب عندنا قبل الشريك</span>}
    </td>
    <td>
      <bdi>{link.reference}</bdi>
    </td>
    <td>
      {link.isPaidToPartner ? "الشريك" : "التاجر نفسه"}
      {link.isPaidToPartner && link.status === "ended" && (
        <span className="block text-xs text-bad">خرج منه وما زال يستلم ماله</span>
      )}
    </td>
    <td className="whitespace-nowrap text-xs text-muted">{formatMoment(link.askedAt)}</td>
    <td>
      <Badge tone={TONES[link.status]}>{PARTNER_LINK_LABELS[link.status]}</Badge>
    </td>
  </tr>
);

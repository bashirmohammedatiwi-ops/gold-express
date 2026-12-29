"use client";

import { KEY_MODE_LABELS, KEY_WORKS, type MerchantKey } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { ButtonLink, Dot, ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { PortalPage } from "../shell/page";
import { PartnerAskCard } from "./partner-ask";
import { ownKeysQuery, stateOf } from "./queries";

/** أنظمته التي ترسل الطلبات وحدها، ولكل واحد مفتاحه */
export function LinkPage() {
  const query = useQuery(ownKeysQuery);
  const list = query.data;
  return (
    <PortalPage
      narrow
      title="الربط"
      description="متجرك يرسل الطلبات وحده"
      actions={
        <ButtonLink variant="gold" href="/link/new">
          <KeyRound aria-hidden className="size-5" />
          مفتاح جديد
        </ButtonLink>
      }
    >
      {list?.asks.map((ask) => (
        <PartnerAskCard key={ask.id} ask={ask} />
      ))}
      {list?.keys.length === 0 ? (
        <HowItStarts />
      ) : (
        <Panel>
          <PanelTitle>ما يعمل باسمك</PanelTitle>
          {list && (
            <Rows>
              {list.keys.map((key) => (
                <KeyRow key={key.id} item={key} />
              ))}
            </Rows>
          )}
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {list && <Guide url={list.guideUrl} />}
    </PortalPage>
  );
}

const KeyRow = ({ item }: { item: MerchantKey }) => {
  const { tone, text } = stateOf(item);
  return (
    <Row
      href={`/link/${item.id}`}
      mark={<Dot tone={tone} />}
      title={item.name}
      detail={
        item.isPartner
          ? "شريك يعمل باسمك"
          : `${KEY_MODE_LABELS[item.mode]}، ${KEY_WORKS[item.work].label}`
      }
      aside={<span className="text-xs text-muted">{text}</span>}
      asideBelow
    />
  );
};

const HowItStarts = () => (
  <Panel>
    <PanelTitle>كيف تبدأ؟</PanelTitle>
    <ol className="grid list-decimal gap-1 ps-10 pe-5 pb-5">
      <li>أنشئ مفتاحاً تجريبياً. طلباته لا يراها أحد عندنا.</li>
      <li>أرسله مع الدليل إلى مبرمجك.</li>
      <li>عندما تنجح التجربة أنشئ المفتاح الحقيقي.</li>
    </ol>
  </Panel>
);

/** صفحتان عامتان على موقع الشركة. تُفتحان في صفحة أخرى فلا يضيع مكانه */
const Guide = ({ url }: { url: string }) => (
  <Panel>
    <PanelTitle>لمن يربط نظامك</PanelTitle>
    <div className="grid gap-3 px-5 pb-5">
      <p>
        <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-link">
          دليل المبرمج
        </a>
        <span className="block text-muted">أرسل رابطه إلى من يربط نظامك.</span>
      </p>
      <p>
        <a
          href={`${url}#woocommerce`}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-link"
        >
          متجرك على WooCommerce؟
        </a>
        <span className="block text-muted">اربطه بنفسك بلا مبرمج.</span>
      </p>
    </div>
  </Panel>
);

"use client";

import type { OwnPayout } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, FileSpreadsheet, Plus } from "lucide-react";
import Link from "next/link";
import {
  ButtonLink,
  Dot,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  StateNote,
  textLink,
} from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";
import { comingText } from "../handover/pickup-time";
import { ownMoneyQuery } from "../money/queries";
import { OrderTable } from "../orders/order-table";
import { PlacesBar } from "../orders/places-bar";
import { orderCountsQuery } from "../orders/queries";
import { OwnShops } from "../partner/own-shops";
import { useCan, useMember } from "../queries";
import { mayAddOrders, NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { handoverWorkQuery } from "../shell/waiting";
import { ActivationSteps } from "./activation";
import { useNeeds } from "./needs";
import { NewDevices } from "./new-devices";
import { OrderShortcuts } from "./order-shortcuts";

/** جوابان في نظرة: ما الذي ينتظرني، وأين طلباتي. والمال بجانبهما */
export function HomePage() {
  const me = useMember();
  const seesOrders = useCan("shipments.read");
  const counts = useQuery({ ...orderCountsQuery, enabled: seesOrders }).data;
  const usesMoney = useCan("money.use");
  const handsOver = useCan("shipments.handover");
  // شريك لا طلبات باسمه هو لا يبدأ بأربعة أصفار
  const hasOwn = !me.isPartner || (counts && counts.running + counts.deliveredToday > 0);
  return (
    <PortalPage
      title={me.merchantName}
      header={
        seesOrders &&
        hasOwn && (
          <div className="pb-4.5">
            <PlacesBar counts={counts} />
          </div>
        )
      }
    >
      {!me.isMerchantActive && (
        <Notice tone="bad">حسابك متوقف الآن، فلا نقبل منه طلبات جديدة. اتصل بفرعك.</Notice>
      )}
      {seesOrders && <OrderShortcuts unprinted={counts?.unprinted} handsOver={handsOver} />}
      <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="grid min-w-0 gap-4.5">
          <NewDevices />
          {me.isHeld && <ActivationSteps />}
          <Needs isIdle={counts?.running === 0} />
          {me.isPartner && <OwnShops />}
        </div>
        <div className="grid min-w-0 gap-4.5">
          {usesMoney && <MoneyNow />}
          {handsOver && <Couriers />}
        </div>
      </div>
    </PortalPage>
  );
}

/** isIdle: لا طلب له في الطريق، فيُدل على أول الطريق */
function Needs({ isIdle }: { isIdle: boolean }) {
  const me = useMember();
  const { cards, orders, hasMore, missing } = useNeeds();
  const isCalm = cards.length === 0 && orders.length === 0;
  // ما وصل يظهر الآن، وما تعذر جلبه يُقال معه
  const isMissing = missing && (isCalm || missing.error);
  return (
    <>
      {!isCalm && <h2 className="text-lg">ما ينتظرك الآن</h2>}
      {cards.map(({ key, card }, index) => (
        <div key={key}>{card(index === 0)}</div>
      ))}
      {orders.length > 0 && (
        <Panel>
          <PanelTitle
            aside={
              hasMore && (
                <Link href="/orders?view=needs" className={textLink}>
                  كلها
                </Link>
              )
            }
          >
            طلبات تنتظر جوابك
          </PanelTitle>
          <OrderTable orders={orders} />
        </Panel>
      )}
      {isMissing && (
        <Panel>
          <ListState
            query={{ ...missing, isPending: missing.isLoading }}
            empty={false}
            emptyText=""
          />
        </Panel>
      )}
      {isCalm && !missing && !me.isPartner && (
        <Panel>
          <StateNote
            icon={CircleCheck}
            title="لا شيء ينتظرك الآن"
            detail={
              isIdle
                ? "أضف طلباً، ثم اطبع ملصقه، ثم اطلب المندوب. وفي كل خطوة نقول لك أين أنت."
                : "إذا احتجنا إليك في طلب ظهر هنا."
            }
          >
            {mayAddOrders(me) && (
              <>
                <ButtonLink variant="gold" href={NEW_ORDER}>
                  <Plus aria-hidden className="size-5" />
                  طلب جديد
                </ButtonLink>
                {isIdle && (
                  <ButtonLink variant="secondary" href="/uploads">
                    <FileSpreadsheet aria-hidden className="size-5" />
                    عندي ملف Excel
                  </ButtonLink>
                )}
              </>
            )}
          </StateNote>
        </Panel>
      )}
    </>
  );
}

/** أين وصل المال الذي طلبه، بكلمة */
function openText({ ownerBy, status }: OwnPayout): string {
  if (ownerBy) return "أوقفناه حتى يؤكده صاحب الحساب.";
  if (status === "out") return "خرج إليك.";
  return status === "approved" ? "وافقنا، وتستلمه الآن." : "يراجعه الفرع الآن.";
}

/** كم له الآن، وكم يأتيه بعده. من طلب ماله يرى ما طلبه، لا صفراً كأن ماله ضاع */
function MoneyNow() {
  const query = useQuery(ownMoneyQuery);
  const money = query.data;
  const open = money?.open;
  return (
    <Panel>
      <PanelTitle
        aside={
          <Link href="/money" className={textLink}>
            افتح المال
          </Link>
        }
      >
        {open ? "المال الذي طلبته" : "جاهز لك الآن"}
      </PanelTitle>
      {money ? (
        <div className="grid gap-1 px-5 pb-5">
          <p className="figure text-3xl">{formatMoney(open ? open.amount : money.available)}</p>
          {open && <p className="font-semibold">{openText(open)}</p>}
          {open && money.available > 0 && (
            <p className="text-muted">جاهز لك غيره: {formatNumber(money.available)}</p>
          )}
          {money.waiting > 0 && (
            <p className="text-muted">
              وصل إلى زبائنك، ونقده في الطريق إلينا: {formatNumber(money.waiting)}
            </p>
          )}
          {money.expected > 0 && (
            <p className="text-muted">في طلبات لم تصل بعد: {formatNumber(money.expected)}</p>
          )}
        </div>
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
    </Panel>
  );
}

/** من طُلب إليه مندوب، فيعرف أنه طُلب ومتى يأتي */
function Couriers() {
  const places = useQuery(handoverWorkQuery).data?.places ?? [];
  const asked = places.flatMap(({ pickup, storeId, storeName, ready }) =>
    pickup ? [{ pickup, storeId, storeName, ready }] : [],
  );
  if (asked.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>المندوب</PanelTitle>
      <Rows>
        {asked.map(({ pickup, storeId, storeName, ready }) => (
          <Row
            key={storeId ?? "own"}
            href="/handover"
            mark={<Dot tone={pickup.isLate || pickup.missed ? "warn" : "good"} />}
            title={comingText(pickup)}
            detail={[storeName, `يأخذ ${formatNumber(ready)}`].filter(Boolean).join("، ")}
          />
        ))}
      </Rows>
    </Panel>
  );
}

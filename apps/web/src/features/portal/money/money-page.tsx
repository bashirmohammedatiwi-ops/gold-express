"use client";

import { counted, OWN_PAYOUT_LABELS, type OwnMoney, type OwnPayout } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dot,
  type DotTone,
  Headline,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useCan, useMember } from "../queries";
import { PortalPage } from "../shell/page";
import { AskMoney } from "./ask-dialog";
import { MONEY_PLACES, type MoneyPlace } from "./money-place";
import { OldBalance } from "./old-balance";
import { OpenPayout } from "./payout-steps";
import { ownMoneyQuery, ownPayoutsQuery } from "./queries";
import { Receivers } from "./receivers";
import { withdrawalOf } from "./withdrawal";

/** ما يُقرأ فوق الرقم الكبير: يخرج له، أو لشريك يستلم عنه، أو يبقى بعد طلب مفتوح */
const labelOf = ({ payeeName, open }: OwnMoney): string =>
  payeeName ? "وصل، ويخرج لشريكك" : open ? "يبقى لك بعد هذا الطلب" : "جاهز لك الآن";

/** كم يطلب الآن، وأين الباقي، ثم كشوفه. كل رقم يفتح ما يعدّه */
export function MoneyPage() {
  const query = useQuery(ownMoneyQuery);
  const isOwner = useCan("account.own");
  const money = query.data;
  return (
    <PortalPage
      title="المال"
      description="بالدينار العراقي"
      download={{ name: "my-money" }}
      header={
        <div className="pb-5">
          <Headline
            value={money ? formatNumber(money.available) : "…"}
            label={money ? labelOf(money) : "جاهز لك الآن"}
            figures={
              money && money.due !== money.available
                ? [{ label: "كل المستحق لك", value: formatNumber(money.due) }]
                : []
            }
          />
        </div>
      }
    >
      {isOwner && <OldBalance />}
      {!money && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {money && (
        <>
          <AskNow money={money} />
          {money.open && <OpenPayout payout={money.open} money={money} />}
          <div className="grid items-start gap-4.5 lg:grid-cols-2">
            <Coming money={money} />
            <div className="grid min-w-0 gap-4.5">
              <Receivers money={money} />
              {money.early && <Early early={money.early} />}
            </div>
          </div>
        </>
      )}
      <Payouts openId={money?.open?.id} />
    </PortalPage>
  );
}

/** الزر الذهبي، أو لماذا لا يخرج ماله الآن */
function AskNow({ money }: { money: OwnMoney }) {
  const me = useMember();
  const [isAsking, setAsking] = useState(false);
  const now = withdrawalOf(money, me);
  if (!now.isOpen) return now.why && <Notice tone="warn">{now.why}</Notice>;
  return (
    <div className="grid sm:justify-start">
      <Button variant="gold" size="main" onClick={() => setAsking(true)}>
        اطلب {formatMoney(money.available)}
      </Button>
      {isAsking && <AskMoney money={money} onClose={() => setAsking(false)} />}
    </div>
  );
}

const TONES: Record<MoneyPlace, DotTone> = { waiting: "warn", reserved: "brand", held: "bad" };
const PLACES = Object.keys(TONES) as MoneyPlace[];

/** ما يأتيه بعد الجاهز. لا يُجمع مع الجاهز: طلب لم يصل قد يرجع */
function Coming({ money }: { money: OwnMoney }) {
  const reads = useCan("shipments.read");
  const shown = PLACES.filter((place) => place === "waiting" || money[place] !== 0);
  return (
    <Panel>
      <PanelTitle>يأتيك بعده</PanelTitle>
      <Rows>
        {shown.map((place) => (
          <Row
            key={place}
            mark={<Dot tone={TONES[place]} />}
            {...MONEY_PLACES[place]}
            aside={<Amount of={money[place]} />}
            href={money[place] === 0 ? undefined : `/money/${place}`}
          />
        ))}
        <Row
          mark={<Dot tone="none" />}
          title="طلبات لم تصل بعد"
          detail="لك إذا وصلت كلها"
          aside={<Amount of={money.expected} />}
          href={reads && money.expected !== 0 ? "/orders?view=running" : undefined}
        />
        {money.owes !== 0 && (
          <Row
            mark={<Dot tone="bad" />}
            title="عليك"
            detail="نخصمه من أول مال يصل"
            aside={<Amount of={-money.owes} />}
          />
        )}
      </Rows>
    </Panel>
  );
}
const Amount = ({ of }: { of: number }) => (
  <bdi className={of < 0 ? "figure text-xl text-bad" : "figure text-xl"}>{formatNumber(of)}</bdi>
);

const Early = ({ early }: { early: NonNullable<OwnMoney["early"]> }) => (
  <Panel>
    <PanelTitle>ندفع لك عند التسليم</PanelTitle>
    <div className="px-5 pb-5">
      <p>
        استعملت {formatNumber(early.used)} من سقفك {formatNumber(early.ceiling)}.
      </p>
      <p className="text-muted">
        {early.isPaused
          ? "متوقف الآن، فيُدفع لك بعد وصول النقد. اتصل بفرعك لتعرف السبب."
          : "ما زاد على السقف يُدفع بعد وصول نقده."}
      </p>
    </div>
  </Panel>
);

const PAYOUT_TONES: Partial<Record<OwnPayout["status"], DotTone>> = {
  paid: "good",
  rejected: "bad",
  cancelled: "none",
};

/** كشوفه من الأحدث. المفتوح منها له بطاقته فوق */
function Payouts({ openId }: { openId: number | undefined }) {
  const query = useInfiniteQuery(ownPayoutsQuery);
  const payouts = query.data?.pages.flatMap((page) => page.items).filter(({ id }) => id !== openId);
  return (
    <Panel>
      <PanelTitle>كشوفك</PanelTitle>
      {payouts && payouts.length > 0 && (
        <Rows>
          {payouts.map(({ id, status, amount, lineCount, paidAt, at, ownerBy }) => (
            <Row
              key={id}
              href={`/money/payouts/${id}`}
              mark={<Dot tone={PAYOUT_TONES[status] ?? "warn"} />}
              title={`كشف ${id}`}
              detail={[
                ownerBy ? "متوقف" : OWN_PAYOUT_LABELS[status],
                counted(lineCount, "request"),
                formatDate(paidAt ?? at),
              ].join("، ")}
              aside={<Amount of={amount} />}
            />
          ))}
        </Rows>
      )}
      <ListState
        query={query}
        empty={payouts?.length === 0}
        emptyText="لا كشف بعد. يظهر هنا بعد أول طلب مال."
      />
      <LoadMore query={query} />
    </Panel>
  );
}

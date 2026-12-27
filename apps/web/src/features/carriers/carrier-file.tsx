"use client";

import { type CarrierFile, can, counted, GOVERNORATES } from "@dahab/shared";
import { HandCoins, Pencil, Plug, ShieldCheck, Truck } from "lucide-react";
import { Page } from "@/components/page";
import {
  BigAmount,
  ButtonLink,
  Dot,
  Headline,
  IconTile,
  Lines,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatDate, formatMoment, formatNumber, pastDay } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { countedStatuses, linkBadge, whoPays } from "./carrier-words";
import { LimitBar, percentOf } from "./limit-bar";

/** ملف الشركة: يبدأ بمن يدفع لمن، وبجانبه ما يحتاج نظرة، كل سطر بزره */
export function CarrierFileView({ carrier }: { carrier: CarrierFile }) {
  const { id, name, startedAt, prices, needs, held, silent, disputedLines } = carrier;
  const places = prices.map(({ governorate }) => GOVERNORATES[governorate]).join("، ");
  const since = startedAt ? `، منذ ${formatDate(startedAt)}` : "";
  return (
    <Page
      title={name}
      back={{ href: "/carriers", label: "رجوع إلى الشركات" }}
      description={places ? `${places}${since}` : "لم تُكتب محافظاتها بعد"}
      download={{ name: "carrier", filters: { id } }}
      actions={<FileActions carrier={carrier} />}
      header={
        <Headline
          value={formatNumber(held)}
          label="شحنة بعهدتها الآن"
          figures={[
            { label: "بلا خبر منذ يوم", value: formatNumber(silent), isAlert: silent > 0 },
            ...(carrier.money
              ? [{ label: "مبلغها مختلف", value: formatNumber(disputedLines) }]
              : []),
          ]}
        />
      }
    >
      {needs.length > 0 && carrier.can.manage && (
        <Notice tone="warn">
          لا تعمل بعد، ولا يخرج إليها شيء حتى يكتمل إعدادها. افتح «تعديل» لترى ما بقي.
        </Notice>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          {carrier.money && <Account carrier={carrier} />}
          {carrier.debtCeiling !== null && carrier.exposure !== null && (
            <Ceiling
              limit={carrier.debtCeiling}
              used={carrier.exposure}
              onTheWay={carrier.onTheWay ?? 0}
            />
          )}
          {!carrier.money && <LinkPanel carrier={carrier} />}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Attention carrier={carrier} />
          <Performance {...carrier.performance} />
          {carrier.money && <LinkPanel carrier={carrier} />}
        </div>
      </div>
    </Page>
  );
}

function FileActions({ carrier: { id, can: may, state } }: { carrier: CarrierFile }) {
  const me = useMe();
  return (
    <>
      {may.manage && (
        <ButtonLink href={`/carriers/${id}/setup`}>
          <Pencil aria-hidden className="size-4" />
          تعديل
        </ButtonLink>
      )}
      <ButtonLink href={`/carriers/${id}/parcels`}>شحناتها</ButtonLink>
      {me.scope === "branch" && can(me, "shipments.store") && state !== "setup" && (
        <ButtonLink href={`/carriers/${id}/give`} variant="gold">
          <Truck aria-hidden className="size-4" />
          سلّمها شحنات
        </ButtonLink>
      )}
    </>
  );
}

function Account({ carrier: { id, money, net, can: may } }: { carrier: CarrierFile }) {
  if (!money || net === null) return null;
  const less = (amount: number) => (amount === 0 ? "0" : `${formatNumber(amount)} −`);
  return (
    <Panel>
      <PanelTitle>الحساب بيننا</PanelTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        <BigAmount label={whoPays(net)}>{formatNumber(Math.abs(net))}</BigAmount>
        <Lines
          items={[
            ["قبضت لنا", formatNumber(money.theirCash)],
            ["أجرتها منه", less(money.theirFee)],
            ...(money.other === 0
              ? []
              : ([
                  [
                    "رواجع وضائع وتصحيح",
                    money.other < 0 ? less(-money.other) : formatNumber(money.other),
                  ],
                ] as const)),
            ["قبضنا لها", less(money.ourCash)],
            ["أجرتنا منه", formatNumber(money.ourFee)],
            ...(money.carried === 0
              ? []
              : ([["خُصم في تسوية لم تُدفع بعد", formatNumber(money.carried)]] as const)),
          ]}
        />
        <div className="flex flex-wrap gap-2.5 *:flex-1">
          {may.settle && net !== 0 && (
            <ButtonLink href={`/carriers/${id}/account`} variant="gold" size="main">
              <HandCoins aria-hidden className="size-5" />
              سوِّ الحساب
            </ButtonLink>
          )}
          <ButtonLink href={`/carriers/${id}/account`} size="main">
            كل البنود
          </ButtonLink>
        </div>
      </div>
    </Panel>
  );
}

function Ceiling({ limit, used, onTheWay }: { limit: number; used: number; onTheWay: number }) {
  const percent = percentOf(used, limit);
  return (
    <Panel>
      <PanelTitle>حد الدين</PanelTitle>
      <div className="flex flex-col gap-2 px-5 pb-5">
        <p className="flex flex-wrap justify-between gap-2">
          <b className="tabular-nums">
            {formatNumber(used)} من {formatNumber(limit)}
          </b>
          <span className="text-muted">{formatNumber(percent)}% من الحد</span>
        </p>
        <LimitBar percent={percent} />
        <p className="text-muted">
          {formatNumber(Math.max(0, used - onTheWay))} عليها، و{formatNumber(onTheWay)} مبالغ شحنات
          بعهدتها أو في الطريق إليها. عند الحد يتوقف الإرسال وحده.
        </p>
      </div>
    </Panel>
  );
}

function Attention({ carrier }: { carrier: CarrierFile }) {
  const { id, silent, unknownCodes, unknownParcels, disputedLines, refusedUpdates } = carrier;
  const { linkError, can: may, link } = carrier;
  const isQuiet = !silent && !unknownCodes && !disputedLines && !refusedUpdates && !linkError;
  return (
    <Panel>
      <PanelTitle>تحتاج نظرة</PanelTitle>
      <Rows>
        {linkError && <Row mark={<Dot tone="bad" />} title="نظامها لا يجيب" detail={linkError} />}
        {silent > 0 && (
          <Row
            mark={<Dot tone="bad" />}
            title={`${counted(silent, "shipment")} بلا خبر منذ يوم`}
            detail={link === "api" ? "سألنا نظامها ولم نجد جديداً" : "اسأل الشركة وسجل ما تقول"}
            aside={<ButtonLink href={`/carriers/${id}/parcels?filter=silent`}>افتحها</ButtonLink>}
          />
        )}
        {disputedLines > 0 && carrier.money && (
          <Row
            mark={<Dot tone="warn" />}
            title={`${counted(disputedLines, "shipment")} مبلغها مختلف`}
            detail={`موقوف ${formatNumber(carrier.money.disputed)} حتى يُحسم`}
            aside={
              <ButtonLink href={`/carriers/${id}/account?filter=disputed`}>
                {may.decide ? "احسمه" : "افتحها"}
              </ButtonLink>
            }
          />
        )}
        {unknownCodes > 0 && (
          <Row
            mark={<Dot tone="warn" />}
            title={`${countedStatuses(unknownCodes)} بلا معنى`}
            detail={`تمنع تحديث ${counted(unknownParcels, "shipment", "object")}`}
            aside={<ButtonLink href={`/carriers/${id}/statuses`}>افتحها</ButtonLink>}
          />
        )}
        {refusedUpdates > 0 && (
          <Row
            mark={<Dot tone="warn" />}
            title={`${counted(refusedUpdates, "time")} قالت ما لا يمكن أن يحدث`}
            aside={<ButtonLink href={`/carriers/${id}/statuses#refused`}>افتحها</ButtonLink>}
          />
        )}
        {isQuiet && <Row mark={<Dot tone="good" />} title="لا شيء يحتاجك الآن" />}
      </Rows>
    </Panel>
  );
}

const span = (hours: number | null): string => {
  if (hours === null) return "لا يُعرف";
  if (hours < 48) return `${formatNumber(Math.max(1, Math.round(hours)))} ساعة`;
  const days = Math.round(hours / 24);
  if (days === 2) return "يومان";
  return `${formatNumber(days)} ${days <= 10 ? "أيام" : "يوماً"}`;
};
function Performance({ finished, delivered, deliverHours, payHours }: CarrierFile["performance"]) {
  const figures = [
    ["سلّمتها", finished === 0 ? "لا يُعرف" : `${Math.round((delivered * 100) / finished)}%`],
    ["مدة التسليم", span(deliverHours)],
    ["مدة السداد", span(payHours)],
  ];
  return (
    <Panel className="bg-sand!">
      <PanelTitle>أداؤها في 30 يوماً</PanelTitle>
      <dl className="grid grid-cols-3 gap-3 px-5 pb-5">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="figure text-xl">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function LinkPanel({ carrier }: { carrier: CarrierFile }) {
  const { id, heardAt, check, link } = carrier;
  const { text, tone } = linkBadge(carrier);
  const heard = heardAt ? `آخر خبر ${formatMoment(heardAt)}` : "لم يصل منها خبر بعد";
  return (
    <Panel>
      <PanelTitle>الربط</PanelTitle>
      <Rows>
        <Row
          mark={<IconTile icon={Plug} tone={tone === "bad" ? "bad" : "brand"} />}
          title={link === "manual" ? "بلا نظام" : text === "يعمل" ? "نظامها يعمل" : text}
          detail={link === "manual" ? "نسجل ما تخبرنا به" : heard}
          aside={
            link !== "manual" && <ButtonLink href={`/carriers/${id}/statuses`}>الحالات</ButtonLink>
          }
        />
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

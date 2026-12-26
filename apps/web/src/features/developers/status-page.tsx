"use client";

import {
  type ApiStatus,
  type GuideLanguage,
  LINK_STATE_LABELS,
  type LinkState,
  LOCALE,
  STATUS_DAYS,
  TIME_ZONE,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { Badge, Notice, Panel, PanelTitle, Row, Rows, type Tone, textLink } from "@/components/ui";
import { DeveloperFrame } from "./developer-frame";

const WORDS = {
  ar: {
    title: "حال خدمة الربط",
    text: "لا يعمل نظامك معنا؟ ابدأ من هنا، تعرف هل العطل عندنا.",
    reading: "نفحص الخدمة…",
    offline: "لم نصل إلى الخدمة. تأكد من اتصالك بالإنترنت.",
    unreachable: "الخدمة لا تجيب الآن. العطل عندنا، ونعمل على إصلاحه.",
    ours: "العطل عندنا، ونعمل على إصلاحه. ما لم يصل من الإشعارات نرسله بعده.",
    yours:
      "لا عطل عندنا الآن. راجع سجل مفتاحك في تطبيق التاجر: حسابي، ثم «الربط مع أنظمتك». تجد فيه كل طلب مرفوض وسببه.",
    checked: "آخر فحص",
    days: `آخر ${STATUS_DAYS} يوماً`,
    up: "عملت",
    comma: "،",
    incidents: "ما حدث",
    none: "لا عطل في هذه المدة.",
    still: "حتى الآن",
    guide: "دليل المبرمج",
  },
  en: {
    title: "API status",
    text: "Your system is not working with us? Start here to see if the problem is ours.",
    reading: "Checking…",
    offline: "We could not reach the service. Check your internet connection.",
    unreachable: "The service is not answering. The problem is ours and we are fixing it.",
    ours: "The problem is ours and we are fixing it. Webhooks that did not reach you will follow.",
    yours:
      "No problem on our side. See your key's log in the merchant app: My account, then «الربط مع أنظمتك» (Integration). It lists every refused request with the reason.",
    checked: "Last checked",
    days: `Last ${STATUS_DAYS} days`,
    up: "up",
    comma: ",",
    incidents: "What happened",
    none: "Nothing in this period.",
    still: "still going",
    guide: "Developer guide",
  },
};
type Words = (typeof WORDS)["ar"];

const LOOKS: Record<LinkState, { tone: Tone; bar: string }> = {
  ok: { tone: "good", bar: "bg-good" },
  slow: { tone: "warn", bar: "bg-gold" },
  late: { tone: "warn", bar: "bg-gold" },
  errors: { tone: "bad", bar: "bg-bad" },
  down: { tone: "bad", bar: "bg-bad" },
};
const EVERY = 30_000;

class NoAnswer extends Error {}

/** الواجهة نفسها قد تعمل وسيرفرنا لا يجيب: هذا عطل عندنا لا في إنترنت القارئ */
async function readStatus(language: GuideLanguage): Promise<ApiStatus> {
  const response = await fetch(`/v1/status?lang=${language}`);
  if (!response.ok) throw new NoAnswer();
  return response.json();
}

export function StatusPage({ language }: { language: GuideLanguage }) {
  const words = WORDS[language];
  const { data: status, error } = useQuery({
    queryKey: ["link-status", language],
    queryFn: () => readStatus(language),
    refetchInterval: EVERY,
    retry: 1,
  });
  return (
    <DeveloperFrame language={language} title={words.title} text={words.text} path="/status">
      <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-5">
        {error ? (
          <Notice tone="bad">
            {error instanceof NoAnswer ? words.unreachable : words.offline}
          </Notice>
        ) : status ? (
          <Shown status={status} language={language} words={words} />
        ) : (
          <p role="status">{words.reading}</p>
        )}
        <Link href={language === "ar" ? "/developers" : "/developers/en"} className={textLink}>
          {words.guide}
        </Link>
      </main>
    </DeveloperFrame>
  );
}

interface Props {
  status: ApiStatus;
  language: GuideLanguage;
  words: Words;
}

function Shown({ status, language, words }: Props) {
  const at = writer(language);
  return (
    <>
      <Panel>
        <div className="flex flex-col gap-3 p-5">
          <p className="flex items-center gap-3 text-2xl font-bold">
            <span aria-hidden className={clsx("size-4 rounded-full", LOOKS[status.state].bar)} />
            {status.state_text}
          </p>
          <p>{status.state === "ok" ? words.yours : words.ours}</p>
          <p className="text-xs text-muted">
            {words.checked}: {at.moment(status.checked_at)}
          </p>
        </div>
      </Panel>
      <Panel>
        <PanelTitle>{words.days}</PanelTitle>
        <ol className="flex h-14 gap-1 px-5 pb-5">
          {status.days.map(({ date, state, up }) => {
            const said = `${at.day(date)}: ${LINK_STATE_LABELS[state][language]}${words.comma} ${words.up} ${up}%`;
            return (
              <li
                key={date}
                title={said}
                className={clsx("max-w-6 flex-1 rounded-sm", LOOKS[state].bar)}
              >
                <span className="sr-only">{said}</span>
              </li>
            );
          })}
        </ol>
      </Panel>
      <Panel>
        <PanelTitle>{words.incidents}</PanelTitle>
        {status.incidents.length === 0 ? (
          <p className="px-5 pb-5 text-muted">{words.none}</p>
        ) : (
          <Rows>
            {status.incidents.map(({ state, since, until }) => (
              <Row
                key={since}
                title={at.moment(since)}
                detail={until === null ? words.still : at.length(since, until)}
                aside={<Badge tone={LOOKS[state].tone}>{LINK_STATE_LABELS[state][language]}</Badge>}
              />
            ))}
          </Rows>
        )}
      </Panel>
    </>
  );
}

/** بتوقيت بغداد في اللغتين */
function writer(language: GuideLanguage) {
  const locale = language === "ar" ? LOCALE : "en-GB";
  const day = { timeZone: TIME_ZONE, day: "numeric", month: "long" } as const;
  const write = (options: Intl.DateTimeFormatOptions) => (iso: string) =>
    new Intl.DateTimeFormat(locale, options).format(new Date(iso));
  const minutes = new Intl.NumberFormat(locale, {
    ...{ style: "unit", unit: "minute", unitDisplay: "long" },
  });
  return {
    day: write(day),
    moment: write({ ...day, hour: "numeric", minute: "2-digit" }),
    length: (since: string, until: string) =>
      minutes.format(Math.round((Date.parse(until) - Date.parse(since)) / 60_000)),
  };
}

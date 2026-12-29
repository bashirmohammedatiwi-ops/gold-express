"use client";

import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { StepsLine } from "@/components/steps-line";
import { ButtonLink, ListState, Panel, Stamp } from "@/components/ui";
import { useCan } from "../queries";
import { NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { MoneyLines } from "./money-lines";
import { PrintLabels } from "./print-labels";
import { orderQuery } from "./queries";

/**
 * بعد الحفظ: أين الطلب، وما بقي عليه حتى يصل المندوب. كان التاجر لا يعرف هل أُرسل أم بقي عنده،
 * والطباعة لا تأتي بعد الإضافة. هنا جملة واحدة، وزر واحد.
 */
export function SavedOrder({ number }: { number: string }) {
  const order = useQuery(orderQuery(number));
  const handsOver = useCan("shipments.handover");
  const data = order.data;
  const isPrinted = data?.isPrinted ?? false;
  /** طُلب المندوب إلى هذا المكان من قبل، فيأخذ هذا مع غيره */
  const isAsked = isPrinted && handsOver && data?.next?.step !== "ask_courier";
  return (
    <PortalPage narrow title={isPrinted ? "طُبع ملصقه" : "حُفظ الطلب"}>
      <Panel className="p-5 sm:p-8">
        <ListState query={order} empty={false} emptyText="" />
        {data && (
          <div className="mx-auto grid max-w-lg gap-6 text-center">
            <Stamp icon={Check} isGood />
            <div>
              <h2 className="text-2xl">
                {isPrinted ? "جاهز للمندوب" : "حُفظ"}: طلب {data.recipientName}
              </h2>
              <p className="mt-1 text-lg">
                {isAsked
                  ? "ألصق الملصق على الطرد. طلبت المندوب من قبل، فيأخذه مع غيره."
                  : isPrinted
                    ? "ألصق الملصق على الطرد. الطلب ما زال عندك."
                    : "الطلب عندك الآن، ولم يُرسل بعد."}
              </p>
            </div>
            <StepsLine
              label="ما بقي حتى يخرج من عندك"
              steps={[
                { label: "حفظته", state: "done" },
                { label: "اطبع ملصقه", state: isPrinted ? "done" : "now" },
                {
                  label: "اطلب المندوب",
                  state: isAsked ? "done" : isPrinted ? "now" : "next",
                },
                { label: "سلّمه له", state: isAsked ? "now" : "next" },
              ]}
            />
            <div className="text-start">
              <MoneyLines paid={data.codAmount} fee={data.fee} net={data.net} />
            </div>
            <div className="grid gap-2.5">
              {isPrinted ? (
                handsOver && (
                  <ButtonLink href="/handover" variant="gold" size="main">
                    {isAsked ? "متى يأتي المندوب؟" : "اطلب المندوب"}
                  </ButtonLink>
                )
              ) : (
                <PrintLabels numbers={[number]} variant="gold" size="main">
                  اطبع الملصق
                </PrintLabels>
              )}
              <div className="flex flex-wrap justify-center gap-2.5 *:flex-1">
                <ButtonLink href={NEW_ORDER}>طلب آخر</ButtonLink>
                <ButtonLink href={`/orders/${number}`}>افتح الطلب</ButtonLink>
              </div>
            </div>
          </div>
        )}
      </Panel>
    </PortalPage>
  );
}

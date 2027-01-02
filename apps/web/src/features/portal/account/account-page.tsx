"use client";

import { GOVERNORATES, type Governorate, inOrderWords, JOBS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Facts } from "@/components/facts";
import { Notice, Panel, PanelTitle } from "@/components/ui";
import { memberMeQuery, useCan, useMember } from "../queries";
import { Places } from "../session/places";
import { PortalPage } from "../shell/page";
import { NewPassword } from "./new-password";
import { NewPhone } from "./new-phone";
import { OrderRules } from "./order-rules";
import { PhoneMessages } from "./phone-messages";
import { StoresPanel } from "./stores-panel";

/** من أنا، وما أستطيع، وأين أعمل. ولصاحب الحساب رقمه وقواعد طلباته */
export function AccountPage() {
  const me = useMember();
  const { data } = useQuery(memberMeQuery);
  const isOwner = me.job === "owner";
  const isOpen = useCan("account.own");
  return (
    <PortalPage narrow title="حسابي">
      {me.isHeld && (
        <Notice tone="warn">
          المال والفريق وقواعد طلباتك تُفتح بعد أن نتصل بك ونوافق على حسابك.
        </Notice>
      )}
      <Panel>
        <PanelTitle
          aside={
            <>
              <NewPassword />
              {isOpen && <NewPhone />}
            </>
          }
        >
          {me.fullName}
        </PanelTitle>
        <Facts
          items={[
            ["هاتفك", <bdi key="phone">{data?.phone}</bdi>],
            ["عملك", isOwner ? JOBS.owner.label : `${JOBS[me.job].label} عند ${me.merchantName}`],
            ...(isOwner
              ? []
              : ([
                  [
                    "متاجرك",
                    me.allStores ? "كل المتاجر" : me.stores.map(({ name }) => name).join("، "),
                  ],
                  ...(me.governorates.length > 0
                    ? ([["محافظاتك", namesOf(me.governorates)]] as const)
                    : []),
                  ["تستطيع", inOrderWords(me.canText)],
                  ...(me.cannotText ? ([["لا تستطيع", inOrderWords(me.cannotText)]] as const) : []),
                ] as [string, string][])),
          ]}
        />
      </Panel>
      {isOpen && <StoresPanel />}
      {isOpen && <OrderRules />}
      {isOpen && <PhoneMessages />}
      {data && data.places.length + data.invites.length > 1 && (
        <section className="grid gap-3">
          <h2 className="text-lg">أين تعمل الآن؟</h2>
          <Places me={data} />
        </section>
      )}
    </PortalPage>
  );
}

const namesOf = (governorates: readonly Governorate[]): string =>
  governorates.map((code) => GOVERNORATES[code]).join("، ");

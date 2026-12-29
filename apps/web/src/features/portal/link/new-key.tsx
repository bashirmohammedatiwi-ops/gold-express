"use client";

import {
  inOrderWords,
  KEY_MODE_LABELS,
  KEY_POWER_LABELS,
  KEY_WORKS,
  type KeyMode,
  type KeyPower,
  type KeyWorkName,
  type NewKey,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  CheckGroup,
  CheckLine,
  FormActions,
  FormError,
  fieldErrors,
  More,
  Notice,
  Panel,
  TextArea,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { useMember } from "../queries";
import { PortalPage } from "../shell/page";
import { ownKeysQuery } from "./queries";
import { SecretPanel } from "./secret-panel";

const MODES = [
  {
    value: "test",
    label: KEY_MODE_LABELS.test,
    about: "ابدأ به. طلباته لا يراها أحد عندنا، ولا تدخل حسابك",
  },
  {
    value: "live",
    label: KEY_MODE_LABELS.live,
    about: "طلبات يستلمها المندوب. نرسل إلى هاتفك رمزاً قبل إنشائه",
  },
] as const;
const WORKS = Object.entries(KEY_WORKS).map(([value, { label, text }]) => ({
  value: value as KeyWorkName,
  label,
  about: inOrderWords(text),
}));

/** ما يطلبه القليل من المفاتيح: صلاحية فوق عمله، ومتاجر بعينها */
function useKeyWork() {
  const { stores } = useMember();
  const [mode, setMode] = useState<KeyMode>("test");
  const [work, setWork] = useState<KeyWorkName>("store");
  const [powers, setPowers] = useState<KeyPower[]>([]);
  const [allStores, setAllStores] = useState(true);
  const [storeIds, setStoreIds] = useState<string[]>([]);
  // الطلب التجريبي لا يدخل كشفاً، ولا يُطلب فيه مبلغ آخر
  const openable = (KEY_WORKS[work].optional as readonly KeyPower[]).filter(
    (power) => mode === "live" || power === "fee.read",
  );
  const opened = powers.filter((power) => openable.includes(power));
  // المال للحساب كله، لا لمتجر
  const asksStores = work !== "accounts" && !opened.includes("money.use") && stores.length > 1;
  return {
    ...{ mode, setMode, work, setWork, opened, setPowers, openable },
    ...{ stores, asksStores, allStores, setAllStores, storeIds, setStoreIds },
    works: WORKS.filter(({ value }) => mode === "live" || value !== "accounts"),
    body: {
      ...{ mode, work, powers: opened },
      storeIds: asksStores && !allStores ? storeIds.map(Number) : null,
    },
  };
}
type KeyWork = ReturnType<typeof useKeyWork>;

/** مفتاح جديد: اسمه، وتجريبي أو حقيقي، وعمله. ثم يظهر مرة واحدة لينسخه */
export function NewKeyPage() {
  const router = useRouter();
  const list = useQuery(ownKeysQuery).data;
  const key = useKeyWork();
  const code = useOwnerCode();
  const save = useSave((body: object) => send<NewKey>("/keys", body));
  const errors = fieldErrors(save.error);
  const isLiveClosed = list?.canGoLive === false;
  const made = save.data;
  if (made) {
    return (
      <PortalPage narrow title={`مفتاح ${made.key.name}`}>
        <SecretPanel
          title="هذا مفتاحك"
          secret={made.secret}
          use="يرسله نظامك مع كل طلب إلينا."
          onDone={() => router.replace(`/link/${made.key.id}`)}
        />
      </PortalPage>
    );
  }
  return (
    <PortalPage narrow title="مفتاح جديد" back={{ href: "/link", label: "الربط" }}>
      <Panel>
        <form
          className="grid gap-5 p-5"
          onSubmit={(event) => {
            const { name, addresses = "", ...fields } = formObject(event);
            if (key.mode === "live" && !code.data) return code.mutate();
            save.mutate({
              ...{ name, ...key.body },
              addresses: addresses.split(/\s+/).filter(Boolean),
              ...(fields.code && { code: fields.code }),
            });
          }}
        >
          <TextField
            label="اسمه"
            name="name"
            placeholder="مثل: متجر الموقع"
            required
            minLength={2}
            maxLength={40}
            error={errors.name}
          />
          {isLiveClosed ? (
            <Notice tone="warn">
              الآن مفاتيح تجريبية فقط. الحقيقي يُفتح عندما تصل رموزنا إلى هاتفك.
            </Notice>
          ) : (
            <RadioCards
              title="تجربة أم عمل؟"
              name="mode"
              options={MODES}
              chosen={key.mode}
              onChoose={(mode) => {
                key.setMode(mode);
                if (mode === "test" && key.work === "accounts") key.setWork("store");
              }}
              error={errors.mode}
            />
          )}
          <RadioCards
            title="ماذا يفعل؟"
            name="work"
            options={key.works}
            chosen={key.work}
            onChoose={key.setWork}
            error={errors.work}
          />
          <More label="إعدادات أخرى" open={save.error ? true : undefined}>
            <KeyExtras work={key} errors={errors} />
          </More>
          {code.data && <OwnerCodeField sent={code.data} error={errors.code} />}
          <FormError error={code.error} />
          <FormActions
            save={{ error: save.error, isPending: save.isPending || code.isPending }}
            label={key.mode === "live" && !code.data ? "أرسل لي الرمز" : "أنشئ المفتاح"}
          />
        </form>
      </Panel>
    </PortalPage>
  );
}

function KeyExtras({ work, errors }: { work: KeyWork; errors: Record<string, string> }) {
  const { openable, opened, setPowers, stores, asksStores, allStores, storeIds } = work;
  return (
    <div className="grid gap-4">
      {openable.length > 0 && (
        <CheckGroup
          title="ويستطيع أيضاً"
          options={openable.map((power) => [power, KEY_POWER_LABELS[power]])}
          chosen={opened}
          onChange={setPowers}
          error={errors.powers}
        />
      )}
      {asksStores && (
        <div>
          <CheckLine checked={allStores} onChange={work.setAllStores}>
            كل المتاجر، والجديد منها أيضاً
          </CheckLine>
          {!allStores && (
            <CheckGroup
              title="أي متاجر؟"
              options={stores.map(({ id, name }) => [String(id), name])}
              chosen={storeIds}
              onChange={work.setStoreIds}
              error={errors.storeIds}
            />
          )}
        </div>
      )}
      <TextArea
        label="عناوين سيرفرك (اختياري)"
        name="addresses"
        dir="ltr"
        rows={3}
        hint="كل عنوان IP في سطر، ولا يعمل المفتاح من غيرها. اتركه فارغاً إذا لا تعرفها"
        error={Object.entries(errors).find(([name]) => name.startsWith("addresses"))?.[1]}
      />
    </div>
  );
}

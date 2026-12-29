"use client";

import { can, type Merchant, type MerchantFile, type MergePreview } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Lines,
  ListState,
  Notice,
  Panel,
  Row,
  Rows,
  TextArea,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoney, formatNumber } from "@/lib/format";
import { mergePreviewQuery, useMe, useSave } from "@/lib/queries";
import { MerchantPicker } from "./merchant-picker";
import { PartnerDialog } from "./partner-dialog";
import { useMayMakePartner } from "./partner-panel";

/**
 * آخر ما في الملف: ما ضُم إليه، وفعلان نادران للإدارة العامة وحدها. الضم يبدّل من يستلم المال،
 * والشريك يعمل نظامه باسم غيره.
 */
export function MergePanel({ merchant }: { merchant: MerchantFile }) {
  const me = useMe();
  const merges = me.scope === "company" && can(me, "merchants.write") && merchant.isActive;
  const [merging, setMerging] = useState(false);
  const partners = useMayMakePartner(merchant);
  const [pairing, setPairing] = useState(false);
  if (!merges && !partners && merchant.merged.length === 0) return null;
  return (
    <Panel>
      <Rows>
        {merchant.merged.map(({ id, name, phone }) => (
          <Row
            key={id}
            href={`/merchants/${id}`}
            title={`ضُم إليه ${name}`}
            detail={
              <>
                <bdi dir="ltr">{phone}</bdi>، وشحناته وكشوفه القديمة في صفحته
              </>
            }
          />
        ))}
        {merges && (
          <Row
            title="كُتب هذا التاجر مرتين؟"
            detail="ضُم حسابه الثاني إلى هذا، فيُدفع له كشف واحد ويبقى البحث بالرقمين"
            aside={
              <Button variant="secondary" onClick={() => setMerging(true)}>
                ضم حساب مكرر
              </Button>
            }
          />
        )}
        {partners && (
          <Row
            title="منصة فيها تجار كثيرون؟"
            detail="اجعل حسابها شريكاً، فيفتح نظامها حسابات تجارها ويرسل شحناتهم بمفتاح واحد"
            aside={
              <Button variant="secondary" onClick={() => setPairing(true)}>
                اجعله شريكاً
              </Button>
            }
          />
        )}
      </Rows>
      {pairing && (
        <PartnerDialog merchant={merchant} partner={null} onClose={() => setPairing(false)} />
      )}
      {merging && <MergeDialog into={merchant} onClose={() => setMerging(false)} />}
    </Panel>
  );
}

function MergeDialog({ into, onClose }: { into: Merchant; onClose: () => void }) {
  const [from, setFrom] = useState<Merchant>();
  const preview = useQuery({
    ...mergePreviewQuery(into.id, from?.id ?? 0),
    enabled: from !== undefined,
  });
  const save = useSave((body: object) =>
    api(`/merchants/${into.id}/merge`, { method: "POST", body }),
  );
  const { data } = preview;
  return (
    <Dialog
      title="ضم حساب مكرر"
      description={`يبقى ${into.name} (${into.phone})، ويُغلق الحساب الثاني. لا يُرجع عنه.`}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(
            { fromId: from?.id, reason: formObject(event).reason },
            { onSuccess: onClose },
          )
        }
      >
        <MerchantPicker value={from} onChange={setFrom} />
        {from && !data && <ListState query={preview} empty={false} emptyText="" />}
        {data?.blocked && <Notice tone="bad">{data.blocked}</Notice>}
        {data && !data.blocked && (
          <>
            <Lines items={changesOf(data, into.name)} />
            <TextArea
              label="كيف عرفت أنه التاجر نفسه؟"
              name="reason"
              required
              error={fieldErrors(save.error).reason}
            />
            <FormActions save={save} label={`ضمّه إلى ${into.name}`} onCancel={onClose} />
          </>
        )}
      </form>
    </Dialog>
  );
}

/** ما سيتغير فعلاً. وما لا يعني هذا الحساب لا يُذكر */
function changesOf(p: MergePreview, into: string): [string, string][] {
  const lines: [string, string | null | false][] = [
    ["الهاتف الثاني", `${p.from.phone}، والبحث به يفتح ${into}`],
    ["شحنات جارية", p.open > 0 && `${formatNumber(p.open)}، تكمل طريقها كما هي`],
    ["ما لم يُدفع له", p.unpaid ? `${formatMoney(p.unpaid)}، يخرج في دفعات ${into}` : null],
    ["متاجر تُفتح هنا", p.stores.join("، ") || null],
    ["أسعاره", p.hasOwnPrices && `لا تنتقل. شحناته الجديدة بأسعار ${into}`],
    ["نظامه المربوط", p.hasKey && `يتوقف عن إضافة الشحنات حتى يأخذ مفتاحاً من ${into}`],
    ["دفعاته وكشوفه القديمة", "تبقى باسمه كما هي"],
  ];
  return lines.filter((line): line is [string, string] => Boolean(line[1]));
}

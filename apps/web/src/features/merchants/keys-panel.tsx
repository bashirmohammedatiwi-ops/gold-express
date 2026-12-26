"use client";

import {
  can,
  KEY_MODE_LABELS,
  KEY_WORKS,
  type MerchantFile,
  type MerchantKey,
  WEBHOOK_STATES,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Badge, Button, Panel, PanelTitle, Table, type Tone } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { merchantKeysQuery, useMe } from "@/lib/queries";

const LINK_TONES: Record<NonNullable<MerchantKey["webhook"]>, Tone> = {
  new: "neutral",
  works: "good",
  down: "warn",
  paused: "bad",
};

/** أنظمة التاجر التي تعمل معنا. ينشئ مفاتيحها هو، ونحن نوقف إذا طلب أو رأينا خطراً */
export function KeysPanel({ merchant }: { merchant: MerchantFile }) {
  const mayStop = can(useMe(), "merchant_teams.stop");
  const { data: keys = [] } = useQuery(merchantKeysQuery(merchant.id));
  const [stopping, setStopping] = useState<MerchantKey>();
  // أغلب التجار بلا نظام، فلا بطاقة فارغة في صفحتهم
  if (keys.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>أنظمة مربوطة بحسابه</PanelTitle>
      <Table head={["المفتاح", "عمله", "المتاجر", "آخر استعمال", "الحالة", "الإشعارات", ""]}>
        {keys.map((key) => (
          <tr key={key.id}>
            <td>
              <span className="block font-semibold">{key.name}</span>
              <span className="text-xs text-muted">
                {key.isPartner ? (
                  "شريك يعمل باسمه"
                ) : (
                  <>
                    {KEY_MODE_LABELS[key.mode]}، ينتهي بـ<bdi dir="ltr">{key.tail}</bdi>
                  </>
                )}
              </span>
            </td>
            <td>{KEY_WORKS[key.work].label}</td>
            <td>{key.stores?.map(({ name }) => name).join("، ") ?? "كل المتاجر"}</td>
            <td className="text-xs text-muted">
              {key.lastUsedAt ? formatMoment(key.lastUsedAt) : "لم يُستعمل بعد"}
            </td>
            <td>
              {key.pausedAt ? (
                <Badge tone="bad">توقف لاستعمال غريب</Badge>
              ) : (
                <Badge tone="good">يعمل</Badge>
              )}
            </td>
            <td>
              {key.webhook ? (
                <Badge tone={LINK_TONES[key.webhook]}>{WEBHOOK_STATES[key.webhook]}</Badge>
              ) : key.isPartner ? (
                "تصل عنوان الشريك"
              ) : (
                "بلا عنوان"
              )}
            </td>
            <td className="text-end">
              {mayStop && (
                <Button
                  variant="quiet"
                  aria-label={`إيقاف ${key.isPartner ? "الشريك" : "مفتاح"} ${key.name}`}
                  onClick={() => setStopping(key)}
                >
                  إيقاف
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {stopping && (
        <NoteDialog
          path={`/merchants/${merchant.id}/keys/${stopping.id}/stop`}
          title={`إيقاف ${stopping.isPartner ? "الشريك" : "مفتاح"} ${stopping.name}`}
          description={
            stopping.isPartner
              ? "يتوقف الشريك عن العمل باسم هذا التاجر الآن. شحناته السابقة تبقى كما هي."
              : "يتوقف نظامه عن العمل معنا الآن ولا يعود هذا المفتاح. ينشئ صاحب الحساب غيره من تطبيقه."
          }
          label="لماذا؟ ومن طلب ذلك؟"
          action="أوقفه الآن"
          onClose={() => setStopping(undefined)}
        />
      )}
    </Panel>
  );
}

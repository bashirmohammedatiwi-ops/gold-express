"use client";

import {
  type OwnOrderPresets,
  type OwnOrderTemplate,
  type OwnSalesChannel,
  parcelHandling,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BookmarkPlus, LayoutTemplate, Store } from "lucide-react";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import { Button, Dialog, FormError, Panel, SelectField } from "@/components/ui";
import { queryString } from "@/lib/api";
import { numberOrNull } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import { own } from "../api";
import { useMember } from "../queries";
import type { Amounts } from "./order-values";
import type { Packing } from "./packing";
import { AddPreset, RemovePreset } from "./preset-actions";

interface Options {
  storeId: number | null;
  packing: Packing;
  onChange: () => void;
  amounts: Amounts;
  hasGoods: boolean;
  hasMore: boolean;
  error?: string | undefined;
}

export function OrderPresets(props: Options) {
  const { storeId, packing, amounts, hasGoods, hasMore, error } = props;
  const { memberId, job, stores } = useMember();
  const [dialog, setDialog] = useState<"save" | "templates" | "channels">();
  const [message, setMessage] = useState("");
  const ready = storeId !== null || stores.length === 0;
  const query = useQuery({
    queryKey: ["order-presets", memberId, storeId],
    queryFn: () => own<OwnOrderPresets>(`/presets${queryString({ storeId })}`),
    enabled: ready,
  });
  if (!ready) return null;
  const channels = query.data?.channels ?? [];
  const templates = query.data?.templates ?? [];
  const canManage = job === "owner" || job === "store_manager";
  const selected = channels.find((c) => c.id === packing.channelId);
  const close = () => setDialog(undefined);
  const done = (text: string) => {
    close();
    setMessage(text);
  };
  const apply = (template: OwnOrderTemplate) => {
    props.onChange();
    packing.setPieces(String(template.pieces));
    packing.setDescription(template.description ?? "");
    packing.setSize(template.parcelSize);
    packing.setFragile(template.fragile);
    packing.choose(template.channelId);
    amounts.setPrice(template.codAmount ? String(template.codAmount) : "");
    amounts.setPrepaid(template.codAmount === 0);
    amounts.setAddsFee(template.addsFee);
    amounts.setValue("");
    done(`طُبّق «${template.name}». راجع المبلغ وتفاصيل الطرد قبل الحفظ.`);
  };
  return (
    <Panel className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => setDialog("templates")}>
          <LayoutTemplate aria-hidden className="size-5" />
          نماذج الإدخال
          {templates.length > 0 && <span className="figure">{templates.length}</span>}
        </Button>
        <Button variant="quiet" onClick={() => setDialog("save")}>
          <BookmarkPlus aria-hidden className="size-5" />
          احفظ كنموذج
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-auto basis-52">
          <SelectField
            label="قناة البيع"
            value={packing.channelId ?? ""}
            error={error}
            onChange={(e) => packing.choose(numberOrNull(e.target.value))}
          >
            <option value="">غير محدد</option>
            <NamedOptions items={channels} />
            {packing.channelId !== null && !selected && (
              <option value={packing.channelId}>قناة غير متاحة</option>
            )}
          </SelectField>
        </div>
        {canManage && (
          <Button variant="quiet" onClick={() => setDialog("channels")}>
            <Store aria-hidden className="size-5" />
            إدارة القنوات
          </Button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm font-semibold text-link">
          {message}
        </p>
      )}
      {query.isError && (
        <div>
          <FormError error={query.error} />
          <Button variant="quiet" onClick={() => void query.refetch()}>
            أعد تحميل النماذج
          </Button>
        </div>
      )}
      {dialog === "save" && (
        <Dialog
          title="احفظ كنموذج"
          onClose={close}
          description="لك وحدك في هذا المتجر. نحفظ تفاصيل البضاعة والمبلغ وطريقة حسابه والقناة، دون بيانات الزبون أو رقم الوصل أو الصور."
        >
          {hasGoods || hasMore ? (
            <p>
              يمكن حفظ نموذج لطرد واحد بوصف مكتوب. لا يمكن حفظ قائمة البضاعة أو عدة طرود في نموذج
              واحد حالياً.
            </p>
          ) : !amounts.isWritten ||
            amounts.amountNote ||
            !Number.isInteger(Number(packing.pieces)) ||
            Number(packing.pieces) < 1 ||
            Number(packing.pieces) > 999 ? (
            <p>اكتب المبلغ وعدد القطع أولاً، أو اختر الدفع المسبق.</p>
          ) : (
            <AddPreset
              kind="templates"
              storeId={storeId}
              fields={{
                description: packing.description.trim() || null,
                pieces: Number(packing.pieces),
                channelId: packing.channelId,
                fragile: packing.fragile,
                parcelSize: packing.size,
                codAmount: amounts.isPrepaid ? 0 : Number(amounts.price),
                addsFee: amounts.addsFee && !amounts.isPrepaid,
              }}
              onAdded={(item) => done(`حُفظ نموذج «${item.name}» دون إنشاء طلب.`)}
            />
          )}
        </Dialog>
      )}
      {dialog === "templates" && (
        <Dialog
          title="نماذج الإدخال"
          onClose={close}
          description="استخدم نموذجاً لاستبدال المبلغ وتفاصيل الطرد والقناة. يبقى الزبون وعنوانه ورقم الوصل كما كتبتها."
        >
          <FormError error={query.error} />
          {query.isPending ? (
            <p>نحمّل نماذجك…</p>
          ) : !query.error && !templates.length ? (
            <p>ما عندك نموذج هنا بعد. اكتب المبلغ وتفاصيل الطرد ثم اختر «احفظ كنموذج».</p>
          ) : (
            <Templates
              templates={templates}
              channels={channels}
              apply={apply}
              disabled={hasGoods || hasMore}
            />
          )}
        </Dialog>
      )}
      {dialog === "channels" && canManage && (
        <Dialog
          title="إدارة قنوات البيع"
          onClose={close}
          description="أضف مصدر الطلب مثل الموقع أو الفرع. يظهر أداؤه في التقرير."
        >
          <AddPreset
            kind="channels"
            storeId={storeId}
            onAdded={(item) => {
              props.onChange();
              packing.choose(item.id);
              done(`أضفنا قناة «${item.name}» واخترناها لهذا الطلب.`);
            }}
          />
          <ul className="mt-3 divide-y divide-line">
            {channels.map((channel) => (
              <li
                key={channel.id}
                className="flex flex-wrap items-center justify-between gap-1 py-2"
              >
                <strong className="wrap-anywhere">{channel.name}</strong>
                <RemovePreset
                  item={channel}
                  kind="channels"
                  onRemoved={() => {
                    if (channel.id === packing.channelId) packing.choose(null);
                  }}
                />
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </Panel>
  );
}

function Templates({
  templates,
  channels,
  apply,
  disabled,
}: {
  templates: OwnOrderTemplate[];
  channels: OwnSalesChannel[];
  apply: (template: OwnOrderTemplate) => void;
  disabled: boolean;
}) {
  return (
    <>
      {disabled && <p className="text-sm">استخدم النموذج قبل اختيار البضاعة أو إضافة طرد آخر.</p>}
      <ul className="grid gap-3">
        {templates.map((t) => (
          <li key={t.id} className="grid gap-1 rounded-control bg-sand p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="wrap-anywhere">{t.name}</strong>
              <span className="font-semibold">
                {t.codAmount === 0 ? "مدفوع مسبقاً" : formatMoney(t.codAmount)}
                {t.addsFee && " + التوصيل"}
              </span>
            </div>
            <p className="text-sm text-muted wrap-anywhere">
              {[
                t.description,
                `عدد القطع ${t.pieces}`,
                parcelHandling(t),
                channels.find((c) => c.id === t.channelId)?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={disabled} onClick={() => apply(t)}>
                استخدم النموذج
              </Button>
              <RemovePreset kind="templates" item={t} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

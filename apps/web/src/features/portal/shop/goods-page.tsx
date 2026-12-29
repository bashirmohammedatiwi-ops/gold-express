"use client";

import type { OwnGood } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  AmountField,
  Badge,
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  ListState,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
  TextField,
} from "@/components/ui";
import { formObject, numberOrNull } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { goodsQuery } from "./queries";

/** أكثر منها لا تُقرأ بنظرة */
const LONG = 12;

/** ما يبيعه. يحفظه مرة، ثم يختاره وهو يكتب الطلب ونجمع ثمنه */
export function GoodsPage() {
  const query = useQuery(goodsQuery);
  const goods = query.data ?? [];
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<OwnGood>();
  const shown = goods.filter(({ name }) => name.includes(text.trim()));
  return (
    <PortalPage
      narrow
      title="البضاعة"
      description="احفظها مرة، واخترها في كل طلب"
      download={{ name: "my-goods" }}
    >
      <NewGood />
      {goods.length > LONG && <SearchInput label="اسم البضاعة" value={text} onChange={setText} />}
      <Panel>
        {shown.length > 0 && (
          <Table head={["البضاعة", "ثمن القطعة", ""]}>
            {shown.map((good) => (
              <tr key={good.id}>
                <td className="max-md:flex-1">
                  <b className="font-semibold">{good.name}</b>
                  {!good.isActive && (
                    <span className="ms-2.5">
                      <Badge>مخفية</Badge>
                    </span>
                  )}
                </td>
                <td className="tabular-nums">
                  {good.price === null ? (
                    <span className="text-muted">بلا ثمن</span>
                  ) : (
                    formatMoney(good.price)
                  )}
                </td>
                <td className="md:text-end">
                  <Button variant="quiet" onClick={() => setEditing(good)}>
                    غيّرها
                    <span className="sr-only">: {good.name}</span>
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={shown.length === 0}
          emptyText={text ? "لا بضاعة بهذا الاسم." : "لا بضاعة محفوظة بعد. اكتب أول واحدة فوق."}
        />
      </Panel>
      {editing && <EditGood good={editing} onClose={() => setEditing(undefined)} />}
    </PortalPage>
  );
}

const bodyOf = ({ name, price }: Record<string, string>) => ({
  name,
  price: numberOrNull(price),
});

/** في الصفحة لا في نافذة: من يبدأ يكتب عشرين بضاعة وراء بعضها */
function NewGood() {
  /** كل حفظ يفتح حقولاً فارغة، ومع الخطأ يبقى ما كُتب */
  const [saved, setSaved] = useState(0);
  const save = useSave((body: object) => send<OwnGood>("/goods", body));
  const errors = fieldErrors(save.error);
  return (
    <Panel>
      <PanelTitle>بضاعة جديدة</PanelTitle>
      <form
        key={saved}
        className="grid items-start gap-4 px-5 pb-5 sm:grid-cols-[minmax(0,1fr)_12rem_auto]"
        onSubmit={(event) =>
          save.mutate(bodyOf(formObject(event)), { onSuccess: () => setSaved(saved + 1) })
        }
      >
        <TextField
          label="اسمها"
          name="name"
          required
          minLength={2}
          // ما يبدأ يكتبه للتالية أثناء الحفظ كان يُمسح معه
          readOnly={save.isPending}
          autoFocus={saved > 0}
          error={errors.name}
        />
        <AmountField
          label="ثمن القطعة (د.ع)"
          name="price"
          min={0}
          required={false}
          readOnly={save.isPending}
          error={errors.price}
          hint="اختياري"
        />
        <Button type="submit" variant="gold" busy={save.isPending} className="sm:mt-6.5">
          أضفها
        </Button>
        <div className="empty:hidden sm:col-span-3">
          <FormError error={save.error} />
        </div>
      </form>
    </Panel>
  );
}

/** المخفية تبقى في طلباتها القديمة، فلا حذف */
function EditGood({ good, onClose }: { good: OwnGood; onClose: () => void }) {
  const save = useSave((body: object) => send<OwnGood>(`/goods/${good.id}`, body, "PUT"));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={good.name} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const fields = formObject(event);
          save.mutate(
            { ...bodyOf(fields), isActive: fields.isActive === "on" },
            { onSuccess: onClose },
          );
        }}
      >
        <TextField
          label="اسمها"
          name="name"
          defaultValue={good.name}
          required
          minLength={2}
          error={errors.name}
        />
        <AmountField
          label="ثمن القطعة (د.ع)"
          name="price"
          min={0}
          required={false}
          defaultValue={good.price ?? undefined}
          error={errors.price}
          hint="الطلبات التي أضفتها قبل الآن لا تتغير"
        />
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={good.isActive}
            className="size-5 shrink-0 accent-brand"
          />
          تظهر عندما أكتب طلباً
        </label>
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

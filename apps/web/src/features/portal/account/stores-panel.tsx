"use client";

import type { OwnStore, OwnStoreAdded } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { ownStoresQuery } from "../shop/queries";

/** متاجره في الحساب الواحد. يفتحها بنفسه في فرعه، ولكل متجر اسمه على ملصقه وعنوان يأتيه المندوب */
export function StoresPanel() {
  const query = useQuery(ownStoresQuery);
  const stores = query.data;
  const [editing, setEditing] = useState<OwnStore | "new">();
  const [keysToFix, setKeysToFix] = useState<readonly string[]>([]);
  return (
    <Panel id="stores">
      <PanelTitle
        aside={
          <Button variant="secondary" onClick={() => setEditing("new")}>
            <Plus aria-hidden className="size-5" />
            متجر جديد
          </Button>
        }
      >
        متاجرك
      </PanelTitle>
      {keysToFix.length > 0 && (
        <div className="px-5 pb-3">
          <Notice tone="warn">
            صار لك أكثر من متجر، فاكتب المتجر في كل طلب يرسله نظامك بهذه المفاتيح:{" "}
            <b>{keysToFix.join("، ")}</b>
          </Notice>
        </div>
      )}
      <ListState
        query={query}
        empty={stores?.length === 0}
        emptyText="حسابك متجر واحد. إذا كان لك متجر آخر فافتحه هنا، وتبقى أسعارك وفرعك كما هي."
      />
      {stores && stores.length > 0 && (
        <Rows>
          {stores.map((store) => (
            <Row
              key={store.id}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {store.name}
                  {!store.isActive && <Badge>متوقف</Badge>}
                </span>
              }
              detail={[store.address ?? "بلا عنوان", store.branchName].join("، ")}
              aside={
                <Button variant="quiet" onClick={() => setEditing(store)}>
                  غيّره
                  <span className="sr-only">: {store.name}</span>
                </Button>
              }
            />
          ))}
        </Rows>
      )}
      {editing && (
        <StoreDialog
          store={editing === "new" ? undefined : editing}
          isSecond={stores?.length === 0}
          onSaved={(added) => {
            setEditing(undefined);
            if (added) setKeysToFix(added.keysToFix);
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Panel>
  );
}

function StoreDialog({
  store,
  isSecond,
  onSaved,
  onClose,
}: {
  store: OwnStore | undefined;
  /** حسابه نفسه كان المتجر، فيصير له اسم بين متاجره */
  isSecond: boolean;
  onSaved: (added?: OwnStoreAdded) => void;
  onClose: () => void;
}) {
  const save = useSave(async (body: object) =>
    store
      ? void (await send(`/stores/${store.id}`, body, "PUT"))
      : send<OwnStoreAdded>("/stores", body),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={store ? store.name : "متجر جديد"}
      description={
        store
          ? undefined
          : "في فرعك نفسه وبأسعارك نفسها. لمتجر في محافظة أخرى راسلنا من «المساعدة»."
      }
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { name, address, isActive } = formObject(event);
          const body = {
            ...{ name, address: address || null },
            ...(store && { isActive: isActive === "on" }),
          };
          save.mutate(body, { onSuccess: (added) => onSaved(added ?? undefined) });
        }}
      >
        <TextField
          label="اسمه"
          name="name"
          defaultValue={store?.name}
          required
          minLength={2}
          error={errors.name}
          hint="يُكتب على الملصق ويقرؤه الزبون"
        />
        <TextField
          label="عنوانه"
          name="address"
          defaultValue={store?.address ?? ""}
          error={errors.address}
          hint="يأتي إليه المندوب"
        />
        {isSecond && !store && (
          <Notice tone="brand">
            يصير حسابك متجرين: الأول باسم حسابك وفيه كل طلباتك حتى الآن، والثاني هذا.
          </Notice>
        )}
        {store && (
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={store.isActive}
              className="size-5 shrink-0 accent-brand"
            />
            يعمل الآن، وتُضاف له طلبات
          </label>
        )}
        <FormActions save={save} label={store ? "احفظ" : "افتحه"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

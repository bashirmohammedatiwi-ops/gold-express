"use client";

import { type FilterValues, onlyReads, type SavedSearch, type ShipmentColumn } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Bookmark, BookmarkMinus, BookmarkPlus } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Strip,
  TextField,
  Toggle,
} from "@/components/ui";
import { api } from "@/lib/api";
import { savedSearchesQuery, useMe, useSave } from "@/lib/queries";
import { isSameSearch } from "./list-filters";

/** ما يُسأل عنه كل يوم في كل فرع */
const READY: [name: string, filters: FilterValues][] = [
  ["الكل", {}],
  ["متأخرة", { late: "true" }],
  ["راجعة لم تصل التاجر", { direction: "return", open: "true" }],
  ["مؤجلة إلى اليوم", { postponed: "today" }],
  ["لم يُدفع للتاجر", { money: "owed" }],
  ["بلا منطقة", { needsArea: "true", open: "true" }],
];

const isOpen = (saved: SavedSearch, filters: FilterValues, columns: ShipmentColumn[]) => {
  const { columns: codes = "", ...values } = saved.filters;
  return isSameSearch(values, filters) && codes === columns.join(",");
};

function useSaved(scope: string) {
  const query = useQuery({
    ...savedSearchesQuery,
    queryKey: [...savedSearchesQuery.queryKey, scope],
  });
  return query.isSuccess ? query.data : [];
}
interface Search {
  scope: string;
  filters: FilterValues;
  columns: ShipmentColumn[];
}

/** بحوث بضغطة: الجاهزة، ثم ما حفظه الموظف لنفسه */
export function SearchTabs({
  scope,
  filters,
  columns,
  onOpen,
}: Search & { onOpen: (values: SavedSearch["filters"]) => void }) {
  const saved = useSaved(scope);
  const mine = saved.find((search) => isOpen(search, filters, columns));
  return (
    <Strip>
      {READY.map(([name, values]) => (
        <Toggle
          key={name}
          pressed={!mine && isSameSearch(values, filters)}
          onChange={() => onOpen(values)}
        >
          {name}
        </Toggle>
      ))}
      {saved.map((search) => (
        <Toggle
          key={search.id}
          pressed={search === mine}
          onChange={() => onOpen({ columns: "", ...search.filters })}
        >
          <Bookmark aria-hidden className="me-1.5 inline size-4" />
          {search.name}
        </Toggle>
      ))}
    </Strip>
  );
}

/** احفظ ما أمامك، أو احذفه إذا كان محفوظاً */
export function SaveSearch({ scope, filters, columns }: Search) {
  const reads = onlyReads(useMe());
  const [open, setOpen] = useState(false);
  const saved = useSaved(scope);
  const mine = saved.find((search) => isOpen(search, filters, columns));
  const remove = useSave((id: number) => api(`/saved-searches/${id}`, { method: "DELETE" }));
  if (reads) return null;
  if (mine) {
    return (
      <Button variant="quiet" busy={remove.isPending} onClick={() => remove.mutate(mine.id)}>
        <BookmarkMinus aria-hidden className="size-4.5" />
        احذفه من المحفوظة
      </Button>
    );
  }
  const isReady = READY.some(([, values]) => isSameSearch(values, filters));
  if (isReady && columns.length === 0) return null;
  return (
    <>
      <Button variant="quiet" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <BookmarkPlus aria-hidden className="size-4.5" />
        احفظ هذا البحث
      </Button>
      {open && <SaveDialog filters={filters} columns={columns} onClose={() => setOpen(false)} />}
    </>
  );
}

function SaveDialog({
  filters,
  columns,
  onClose,
}: Omit<Search, "scope"> & { onClose: () => void }) {
  const save = useSave((name: string) => {
    const chosen = Object.entries({ ...filters, columns: columns.join(",") });
    return api("/saved-searches", {
      method: "POST",
      body: { name, filters: Object.fromEntries(chosen.filter(([, value]) => value)) },
    });
  });
  return (
    <Dialog
      title="احفظ هذا البحث"
      description="يظهر لك وحدك فوق القائمة، من أي جهاز. بحث عن «اليوم» يبقى عن اليوم كلما فتحته."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name"));
          save.mutate(name, { onSuccess: onClose });
        }}
        className="grid gap-5"
      >
        <TextField
          label="اسمه"
          name="name"
          maxLength={40}
          required
          autoFocus
          placeholder="مثلاً: راجع البصرة"
          error={fieldErrors(save.error).name}
        />
        <FormActions save={save} label="احفظه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

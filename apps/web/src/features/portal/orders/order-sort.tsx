import { OWN_ORDER_SORTS, type OwnOrderSort } from "@dahab/shared";
import { FilterSelect } from "@/components/ui";

const labels: Record<OwnOrderSort, readonly [string, string, string]> = {
  reference: ["رقم الوصل", "رقم الوصل تصاعدياً", "رقم الوصل تنازلياً"],
  area: ["المنطقة", "المنطقة من أ إلى ي", "المنطقة من ي إلى أ"],
  governorate: ["المحافظة", "المحافظة من أ إلى ي", "المحافظة من ي إلى أ"],
  codAmount: ["المبلغ", "المبلغ الأقل أولاً", "المبلغ الأعلى أولاً"],
  createdAt: ["تاريخ الإضافة", "تاريخ الإضافة من الأقدم", "تاريخ الإضافة من الأحدث"],
};

export function sortOf(field: string, direction: string) {
  const sort = OWN_ORDER_SORTS.find((key) => key === field);
  if (!sort) return {};
  const order = direction === "desc" ? "desc" : "asc";
  return { sort, order } as const;
}

export function OrderSort({
  sorting,
  onChange,
}: {
  sorting: ReturnType<typeof sortOf>;
  onChange: (next: { sort: string; order: string }) => void;
}) {
  return (
    <FilterSelect
      label="ترتيب الطلبات"
      className="shrink-0 grow-0! sm:w-56!"
      value={sorting.sort ? `${sorting.sort}:${sorting.order}` : ""}
      onChange={(event) => {
        const [sort = "", order = ""] = event.target.value.split(":");
        onChange({ sort, order });
      }}
    >
      <option value="">الترتيب الافتراضي</option>
      {OWN_ORDER_SORTS.map((sort) => (
        <optgroup key={sort} label={labels[sort][0]}>
          <option value={`${sort}:asc`}>{labels[sort][1]}</option>
          <option value={`${sort}:desc`}>{labels[sort][2]}</option>
        </optgroup>
      ))}
    </FilterSelect>
  );
}

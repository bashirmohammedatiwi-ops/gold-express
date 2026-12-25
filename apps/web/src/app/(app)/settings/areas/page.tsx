"use client";

import { type Area, can, GOVERNORATES } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Badge,
  Button,
  FilterSelect,
  ListState,
  Pages,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
} from "@/components/ui";
import { AreaDialog } from "@/features/areas/area-dialog";
import { useFilters } from "@/lib/filters";
import { areasQuery, useMe } from "@/lib/queries";

const PAGE_SIZE = 50;

export default function AreasPage() {
  const canWrite = can(useMe(), "prices.write");
  const query = useQuery(areasQuery);
  const [{ governorate }, setFilters] = useFilters("governorate");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Area | "new">();
  const areas = (query.data ?? []).filter(
    (area) =>
      (!governorate || area.governorate === governorate) && area.name.includes(search.trim()),
  );

  return (
    <Panel>
      <PanelTitle
        aside={
          canWrite && (
            <Button onClick={() => setOpen("new")}>
              <Plus aria-hidden className="size-4" />
              منطقة جديدة
            </Button>
          )
        }
      >
        المناطق ومن يوصل إليها
      </PanelTitle>
      <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
        <SearchInput
          label="اسم المنطقة"
          value={search}
          onChange={(text) => {
            setSearch(text);
            setPage(1);
          }}
        />
        <FilterSelect
          label="المحافظة"
          value={governorate}
          onChange={(event) => {
            setFilters({ governorate: event.target.value });
            setPage(1);
          }}
        >
          <option value="">كل المحافظات</option>
          <LabelOptions labels={GOVERNORATES} />
        </FilterSelect>
      </div>
      {areas.length > 0 && (
        <>
          <Table head={["المنطقة", "المحافظة", "الموقع", "الفرع الموصّل", "الحالة", ""]}>
            {areas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((area) => (
              <tr key={area.id}>
                <td className="font-semibold">{area.name}</td>
                <td>{GOVERNORATES[area.governorate]}</td>
                <td>{area.isCenter ? "المركز" : "الأطراف"}</td>
                <td>{area.branchName}</td>
                <td>
                  <Badge tone={area.isActive ? "good" : "bad"}>
                    {area.isActive ? "نوصل لها" : "متوقفة"}
                  </Badge>
                </td>
                <td className="text-end">
                  {canWrite && (
                    <Button
                      variant="quiet"
                      aria-label={`تعديل ${area.name}`}
                      onClick={() => setOpen(area)}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pages page={page} size={PAGE_SIZE} total={areas.length} onChange={setPage} />
        </>
      )}
      <ListState
        query={query}
        empty={areas.length === 0}
        emptyText={
          query.data?.length ? "لا توجد منطقة بهذا البحث." : "أضف المناطق حتى تُقبل الشحنات إليها."
        }
      />
      {open && (
        <AreaDialog
          area={open === "new" ? null : open}
          governorate={governorate}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}

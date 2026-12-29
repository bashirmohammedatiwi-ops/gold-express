"use client";

import { type Area, can, GOVERNORATES, ZONE_CODES, ZONE_NAMES, zoneOf } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { FileUp, ListChecks, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { SetupFileDialog } from "@/components/setup-file-dialog";
import {
  Badge,
  Button,
  CheckLine,
  FilterSelect,
  ListState,
  Pages,
  Panel,
  PanelTitle,
  SearchInput,
  Table,
} from "@/components/ui";
import { AreaDialog } from "@/features/areas/area-dialog";
import { ZoneBar } from "@/features/areas/zone-bar";
import { zoneLabel } from "@/features/prices/destination-grid";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { areasQuery, useMe } from "@/lib/queries";

const PAGE_SIZE = 50;

export default function AreasPage() {
  const canWrite = can(useMe(), "prices.write");
  const query = useQuery(areasQuery);
  const [filters, setFilters] = useFilters("governorate", "zone");
  const { governorate } = filters;
  const zone = ZONE_CODES.find((code) => code === filters.zone);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Area | "new" | "file">();
  const [selected, setSelected] = useState<ReadonlySet<number> | null>(null);
  const areas = (query.data ?? []).filter(
    (area) =>
      (!governorate || area.governorate === governorate) &&
      (!zone || zoneOf(area.isCenter) === zone) &&
      area.name.includes(search.trim()),
  );
  const filter = (change: Parameters<typeof setFilters>[0]) => {
    setFilters(change);
    setPage(1);
  };
  const select = (ids: number[], on: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  };

  return (
    <Panel>
      <PanelTitle
        aside={
          canWrite && (
            <div className="flex flex-wrap gap-2.5">
              <Button variant="secondary" onClick={() => setOpen("file")}>
                <FileUp aria-hidden className="size-4" />
                من Excel
              </Button>
              <Button onClick={() => setOpen("new")}>
                <Plus aria-hidden className="size-4" />
                منطقة جديدة
              </Button>
            </div>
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
          onChange={(event) => filter({ governorate: event.target.value })}
        >
          <option value="">كل المحافظات</option>
          <LabelOptions labels={GOVERNORATES} />
        </FilterSelect>
        <FilterSelect
          label="الموقع"
          value={zone ?? ""}
          onChange={(event) => filter({ zone: event.target.value })}
        >
          <option value="">المركز والأطراف</option>
          <LabelOptions labels={ZONE_NAMES} />
        </FilterSelect>
        {canWrite && (
          <Button
            variant="secondary"
            aria-pressed={selected !== null}
            onClick={() => setSelected(selected ? null : new Set())}
          >
            <ListChecks aria-hidden className="size-4.5" />
            {selected ? "ألغِ التحديد" : "حدد"}
          </Button>
        )}
      </div>
      {selected && areas.length > 0 && (
        <div className="bg-brand-tint px-4 py-1.5">
          <CheckLine
            checked={areas.every(({ id }) => selected.has(id))}
            onChange={(on) =>
              select(
                areas.map(({ id }) => id),
                on,
              )
            }
          >
            كل ما في هذا البحث: {formatNumber(areas.length)}
          </CheckLine>
        </div>
      )}
      {areas.length > 0 && (
        <>
          <Table head={["المنطقة", "المحافظة", "الموقع", "الفرع الموصّل", "الحالة", ""]}>
            {areas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((area) => (
              <tr key={area.id}>
                <td className="font-semibold">
                  <span className="flex items-center gap-3">
                    {selected && (
                      <input
                        type="checkbox"
                        aria-label={`تحديد ${area.name}`}
                        checked={selected.has(area.id)}
                        onChange={(event) => select([area.id], event.target.checked)}
                        className="size-6 shrink-0 accent-brand"
                      />
                    )}
                    {area.name}
                  </span>
                </td>
                <td>{GOVERNORATES[area.governorate]}</td>
                <td>{zoneLabel(area.isCenter)}</td>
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
      {selected && <ZoneBar ids={[...selected]} onClear={() => setSelected(null)} />}
      {open === "file" && (
        <SetupFileDialog kind="areas" title="المناطق من Excel" onClose={() => setOpen(undefined)} />
      )}
      {open && open !== "file" && (
        <AreaDialog
          area={open === "new" ? null : open}
          governorate={governorate}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}

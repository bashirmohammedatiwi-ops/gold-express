"use client";

import { CARRIED_BY, type CarriedBy, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { PickList } from "@/components/pick-list";
import {
  Button,
  CheckLine,
  Dialog,
  FormActions,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { RouteFields, routeBody } from "@/features/branch-routes/route-fields";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { branchNamesQuery } from "@/lib/work-queries";

/** مسار من الفرع الجديد إلى فرع آخر، قبل أن يُحفظ */
export type NewRoute = ReturnType<typeof routeBody> & {
  branchId: number;
  branchName: string;
  bothWays: boolean;
};

const describe = (route: NewRoute) =>
  [
    route.haulerName ?? CARRIED_BY[route.carriedBy as CarriedBy],
    `المركز ${formatNumber(route.costCenter)}`,
    `الأطراف ${formatNumber(route.costOutskirts)}`,
    route.costTrip > 0 && `الرحلة ${formatNumber(route.costTrip)}`,
    route.bothWays ? "ذهاباً ورجوعاً" : "ذهاباً فقط",
  ]
    .filter(Boolean)
    .join("، ");

/** مسارات الفرع الجديد إلى الفروع الأخرى. تُضاف لعدة فروع بالأرقام نفسها، ثم يُضاف ما يختلف وحده */
export function RoutesPanel({
  routes,
  onChange,
  errors,
}: {
  routes: readonly NewRoute[];
  onChange: (routes: NewRoute[]) => void;
  errors: Record<string, string>;
}) {
  const [isAdding, setAdding] = useState(false);
  const errorOf = (index: number) =>
    Object.entries(errors).find(([field]) => field.startsWith(`routes.${index}.`))?.[1];
  return (
    <Panel>
      <PanelTitle
        aside={
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            أضف مسارات
          </Button>
        }
      >
        المسارات إلى الفروع الأخرى
      </PanelTitle>
      {routes.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted">
          من يحمل بينه وبين كل فرع، وكم يكلّف الشركة، ومتى يخرج.
        </p>
      ) : (
        <Rows>
          {routes.map((route, index) => (
            <Row
              key={route.branchId}
              title={route.branchName}
              detail={
                <>
                  {describe(route)}
                  {errorOf(index) && <span className="block text-bad">{errorOf(index)}</span>}
                </>
              }
              aside={
                <Button
                  variant="quiet"
                  aria-label={`احذف مسار ${route.branchName}`}
                  onClick={() => onChange(routes.filter((other) => other !== route))}
                >
                  <X aria-hidden className="size-4" />
                </Button>
              }
            />
          ))}
        </Rows>
      )}
      {isAdding && (
        <NewRoutesDialog
          taken={routes.map(({ branchId }) => branchId)}
          onAdd={(added) => {
            onChange([...routes, ...added]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Panel>
  );
}

function NewRoutesDialog({
  taken,
  onAdd,
  onClose,
}: {
  taken: readonly number[];
  onAdd: (routes: NewRoute[]) => void;
  onClose: () => void;
}) {
  const names = useQuery(branchNamesQuery).data ?? [];
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [days, setDays] = useState<number[]>([]);
  const [bothWays, setBothWays] = useState(true);
  return (
    <Dialog
      title="مسارات الفرع الجديد"
      description="اختر الفروع التي لها الأرقام نفسها. ما يختلف تضيفه بعدها وحده."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.stopPropagation();
          const route = routeBody(formObject(event), days);
          onAdd(
            names
              .filter(({ id }) => chosen.has(id))
              .map(({ id, name }) => ({ ...route, branchId: id, branchName: name, bothWays })),
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="min-w-0 sm:col-span-2">
          <PickList
            label="إلى أي الفروع؟"
            items={names.filter(({ id }) => !taken.includes(id))}
            chosen={chosen}
            onChange={setChosen}
            emptyText="لكل الفروع مسار."
          />
        </div>
        <RouteFields days={days} onDays={setDays} errors={{}} />
        <div className="sm:col-span-2">
          <CheckLine checked={bothWays} onChange={setBothWays}>
            أضف الرجوع أيضاً بالأرقام نفسها
          </CheckLine>
        </div>
        <div className="sm:col-span-2">
          <FormActions
            save={{ error: null, isPending: false }}
            label={
              chosen.size > 0
                ? `أضف مسارات إلى ${counted(chosen.size, "branch", "object")}`
                : "اختر الفروع"
            }
            onCancel={onClose}
          />
        </div>
      </form>
    </Dialog>
  );
}

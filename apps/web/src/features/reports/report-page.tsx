"use client";

import { REPORTS, type ReportName } from "@dahab/shared";
import { CalendarDays } from "lucide-react";
import type { ReactNode } from "react";
import { Page } from "@/components/page";
import { type Figure, Headline } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { PeriodPicker, PlacePicker } from "./report-filters";
import { type Placed, usePlaceName } from "./use-report";

interface Chosen extends Placed {
  from: string;
  to: string;
}

/**
 * صفحة تقرير: اسمه ومكانه، ورقمه الأول، ثم ما يُختار، ثم سطر يقول من أي يوم عُدّت الأرقام.
 * children الجداول والرسوم.
 */
export function ReportPage({
  name,
  filters,
  onChange,
  headline,
  choices,
  countedBy,
  hasPeriod = true,
  hasPlace = true,
  file = `report-${name}`,
  children,
}: {
  name: ReportName;
  /** ما في الرابط كله، ويخرج الملف به */
  filters: Chosen & Record<string, string>;
  onChange: (change: Partial<Chosen>) => void;
  headline?: { value: ReactNode; label: ReactNode; figures?: Figure[] } | false | undefined;
  /** ما يخص هذا التقرير من الاختيار، بعد الأيام والمكان */
  choices?: ReactNode;
  /** جملة: من أي يوم عُدّ كل رقم هنا */
  countedBy: ReactNode;
  /** false لما يصف الآن وحده */
  hasPeriod?: boolean;
  /** false لما يُحسب على الشركة كلها */
  hasPlace?: boolean;
  /** ملف ما فُتح داخل التقرير، إذا كان غير ملفه */
  file?: string;
  children: ReactNode;
}) {
  const me = useMe();
  const place = usePlaceName(filters);
  return (
    <Page
      title={REPORTS[name].label}
      // من يختار المكان يقرؤه في الاختيار نفسه
      description={hasPlace ? me.scope !== "company" && place : "الشركة كلها"}
      back={{ href: "/reports", label: "كل التقارير" }}
      download={{ name: file, filters }}
      header={headline && <Headline {...headline} />}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {hasPeriod && <PeriodPicker from={filters.from} to={filters.to} onChange={onChange} />}
        {hasPlace && <PlacePicker {...filters} onChange={onChange} />}
        {choices}
      </div>
      {/* على الشاشة العريضة سطر واحد، وعلى الهاتف خمسة تدفع الأرقام إلى أسفل، فمكانه بعدها */}
      <p className="flex items-start gap-2 text-muted max-md:order-last">
        <CalendarDays aria-hidden className="mt-1 size-4 shrink-0" />
        <span>{countedBy}</span>
      </p>
      {children}
    </Page>
  );
}

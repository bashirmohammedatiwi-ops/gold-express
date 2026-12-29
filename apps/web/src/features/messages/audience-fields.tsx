"use client";

import { AUDIENCES, type Audience, type AudienceBody, type Merchant } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { Button, SelectField } from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { branchesQuery, regionsQuery, useMe } from "@/lib/queries";

export interface AudienceDraft {
  /** فارغ كل نطاقه، أو ‎region:3‎ أو ‎branch:7‎ */
  place: string;
  who: Audience | "named";
  named: Merchant[];
}

export const NO_AUDIENCE: AudienceDraft = { place: "", who: "all", named: [] };

export function audienceOf({ place, who, named }: AudienceDraft): Omit<AudienceBody, "byPhone"> {
  const [kind, id] = place.split(":");
  const isNamed = who === "named";
  return {
    // من يُختار باسمه لا يهم مكانه
    regionId: !isNamed && kind === "region" ? Number(id) : null,
    branchId: !isNamed && kind === "branch" ? Number(id) : null,
    audience: isNamed ? "all" : who,
    merchantIds: isNamed ? named.map((merchant) => merchant.id) : [],
  };
}

/** من منهم، ثم أين. أو بأسمائهم واحداً واحداً */
export function AudienceFields({
  draft,
  onChange,
  error,
}: {
  draft: AudienceDraft;
  onChange: (draft: AudienceDraft) => void;
  error: string | undefined;
}) {
  const { scope } = useMe();
  const branches = useQuery(branchesQuery).data ?? [];
  const regions = useQuery({ ...regionsQuery, enabled: scope === "company" }).data ?? [];
  const { place, who, named } = draft;
  const isNamed = who === "named";
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <SelectField
        label="التجار"
        value={who}
        onChange={(event) =>
          onChange({ ...draft, who: event.target.value as AudienceDraft["who"] })
        }
        error={error}
      >
        <LabelOptions labels={AUDIENCES} />
        <option value="named">أختارهم بأسمائهم</option>
      </SelectField>
      {!isNamed && scope !== "branch" && (
        <SelectField
          label="أين"
          value={place}
          onChange={(event) => onChange({ ...draft, place: event.target.value })}
        >
          <option value="">{scope === "company" ? "كل الشركة" : "كل الإقليم"}</option>
          {regions.length > 0 && (
            <optgroup label="إقليم">
              <NamedOptions items={regions.map(({ id, name }) => ({ id: `region:${id}`, name }))} />
            </optgroup>
          )}
          <optgroup label="فرع">
            <NamedOptions items={branches.map(({ id, name }) => ({ id: `branch:${id}`, name }))} />
          </optgroup>
        </SelectField>
      )}
      {isNamed && (
        <div className="grid gap-3 sm:col-span-2">
          {named.length > 0 && (
            <ul aria-label="من اخترتهم" className="flex flex-wrap gap-2">
              {named.map(({ id, name }) => (
                <li key={id}>
                  <Button
                    variant="secondary"
                    aria-label={`أزل ${name}`}
                    onClick={() =>
                      onChange({ ...draft, named: named.filter((other) => other.id !== id) })
                    }
                  >
                    {name}
                    <X aria-hidden className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <MerchantPicker
            // بعد كل اختيار يبدأ البحث من جديد
            key={named.length}
            value={undefined}
            onChange={(merchant) => {
              if (!merchant || named.some(({ id }) => id === merchant.id)) return;
              onChange({ ...draft, named: [...named, merchant] });
            }}
          />
        </div>
      )}
    </div>
  );
}

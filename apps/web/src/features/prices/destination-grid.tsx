import type { Governorate } from "@dahab/shared";
import type { ReactNode } from "react";
import { GOVERNORATE_LIST } from "@/components/choices";
import { Table } from "@/components/ui";

/** وجهة السعر: محافظة، ومركزها أو أطرافها */
export interface Destination {
  governorate: Governorate;
  isCenter: boolean;
}

export const zoneLabel = (isCenter: boolean): string => (isCenter ? "المركز" : "الأطراف");

/** جدول كل الوجهات، خانة للمركز وخانة للأطراف */
export function DestinationGrid({ cell }: { cell: (to: Destination, label: string) => ReactNode }) {
  return (
    <Table head={["المحافظة", zoneLabel(true), zoneLabel(false)]}>
      {GOVERNORATE_LIST.map(([governorate, name]) => (
        // المحافظة وسعراها في سطر واحد على الهاتف، فلا سطر ثانٍ تحتها
        <tr key={governorate} className="max-md:py-1! max-md:after:hidden">
          <th scope="row" className="px-4 text-start font-semibold max-md:min-w-20!">
            {name}
          </th>
          {[true, false].map((isCenter) => (
            <td key={String(isCenter)} data-in-line className="py-1.5!">
              {cell({ governorate, isCenter }, `${name}، ${zoneLabel(isCenter)}`)}
            </td>
          ))}
        </tr>
      ))}
    </Table>
  );
}

/** خانة تُفتح للتعديل لمن يملك ذلك، ونص عادي لغيره */
export function EditableCell({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit: (() => void) | undefined;
  children: ReactNode;
}) {
  if (!onEdit) return children;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onEdit}
      className="min-h-11 min-w-28 rounded-control border border-transparent px-3 py-1 max-md:min-w-11 max-md:px-1 text-start hover:border-control-line hover:bg-sand"
    >
      {children}
    </button>
  );
}

import type { CustomerAddress } from "@dahab/shared";
import { useState } from "react";
import type { RecipientValues } from "./shipment-input";

export type RecipientFieldName =
  "recipientPhone" | "recipientPhone2" | "recipientName" | "governorate" | "areaId" | "address";
type Texts = Record<RecipientFieldName, string>;

const textsOf = (values: RecipientValues): Texts => ({
  recipientPhone: values.phone ?? "",
  recipientPhone2: values.phone2 ?? "",
  recipientName: values.recipientName ?? "",
  governorate: values.governorate ?? "",
  areaId: values.areaId?.toString() ?? "",
  address: values.address ?? "",
});

/** ما كُتب عن الزبون. ما امتلأ من سجله يُمسح إذا تغير الرقم أو التاجر، ولو عُدّل بعدها */
export function useRecipient(values: RecipientValues, merchantId: number | undefined) {
  const [texts, setTexts] = useState(() => textsOf(values));
  const customer = `${merchantId}:${texts.recipientPhone}`;
  const [filled, setFilled] = useState<{ customer: string; names: RecipientFieldName[] }>();

  const without = (names: RecipientFieldName[]): Texts => ({
    ...texts,
    ...Object.fromEntries(names.map((name) => [name, ""])),
  });
  if (filled && filled.customer !== customer) {
    setTexts(without(filled.names));
    setFilled(undefined);
  }

  return {
    texts,
    write: (changed: Partial<Texts>) => setTexts((old) => ({ ...old, ...changed })),
    /** ما كتبه الموظف بيده لا يتغير، والمحافظة ومنطقتها معاً */
    fill: (found: CustomerAddress) => {
      const mine = without(filled?.names ?? []);
      const known = textsOf({ ...found, recipientName: found.name });
      const isPlaceEmpty = mine.governorate === "";
      const names = (Object.keys(known) as RecipientFieldName[]).filter((name) =>
        name === "governorate" || name === "areaId"
          ? isPlaceEmpty && known[name] !== ""
          : mine[name] === "" && known[name] !== "",
      );
      setTexts({ ...mine, ...Object.fromEntries(names.map((name) => [name, known[name]])) });
      setFilled({ customer, names });
    },
  };
}

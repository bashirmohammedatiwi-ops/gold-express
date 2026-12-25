/** ما يدخل نموذج الشحنة وما يخرج منه إلى السيرفر */
import type { CustomerMessage, Phones, Shipment } from "@dahab/shared";
import { numberOrNull } from "@/lib/form";

type Fields = Record<string, string>;
type Known<T> = { [Key in keyof T]?: T[Key] | null };

export type RecipientValues = Known<
  Pick<Shipment, "recipientName" | "governorate" | "areaId" | "address"> & Phones
>;
export type ParcelValues = Known<
  Pick<Shipment, "codAmount" | "declaredValue" | "pieces" | "allowOpen" | "description" | "notes">
>;

export const valuesOf = ({
  name,
  landmark,
  codAmount,
  ...rest
}: CustomerMessage): { recipient: RecipientValues; parcel: ParcelValues } => ({
  recipient: { ...rest, recipientName: name, address: landmark },
  parcel: { codAmount },
});

export const recipientOf = (fields: Fields) => ({
  recipientPhone: fields.recipientPhone,
  recipientPhone2: fields.recipientPhone2 || null,
  recipientName: fields.recipientName,
  governorate: fields.governorate,
  areaId: numberOrNull(fields.areaId),
  address: fields.address,
});

export const parcelOf = (fields: Fields) => ({
  codAmount: Number(fields.codAmount),
  declaredValue: numberOrNull(fields.declaredValue),
  pieces: Number(fields.pieces),
  allowOpen: fields.allowOpen === "true",
  description: fields.description,
  notes: fields.notes,
});

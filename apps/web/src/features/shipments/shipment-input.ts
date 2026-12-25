/** من حقول النموذج إلى ما يطلبه السيرفر */
import { numberOrNull } from "@/lib/form";

type Fields = Record<string, string>;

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

/** جسم الطلب كما أرسله نظام التاجر: يُقرأ بمخططه، ويُنبَّه إلى ما لم نحفظه منه */
import type { ApiLocation, ApiShipment, ApiWarningCode } from "@dahab/shared";
import type { z } from "zod";
import { ApiProblem, problemOf } from "./api-problem.ts";
import { warningsOf } from "./api-shipment-view.ts";

export function readSent<S extends z.ZodType>(schema: S, sent: unknown): z.output<S> {
  if (typeof sent !== "object" || sent === null) throw new ApiProblem(422, "wrong_type");
  const read = schema.safeParse(sent);
  if (!read.success) throw problemOf(read.error.issues, sent);
  return read.data;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** known الحقول التي نعرفها: للشحنة، ثم لكل طرد إن كان فيه طرود */
export function unkeptIn(
  sent: unknown,
  { location }: { location: ApiLocation | null },
  [own = {}, ofParcel = {}]: readonly object[],
): ApiShipment["warnings"] {
  if (!isObject(sent)) return [];
  const codes: ApiWarningCode[] = [];
  if (sent.location && !location) codes.push("location_ignored");
  const parcels = Array.isArray(sent.parcels) && "parcels" in own ? sent.parcels : [];
  const isUnknown = (value: unknown, known: object) =>
    isObject(value) && Object.keys(value).some((key) => !Object.hasOwn(known, key));
  if (isUnknown(sent, own) || parcels.some((parcel) => isUnknown(parcel, ofParcel))) {
    codes.push("unknown_fields");
  }
  return warningsOf(codes);
}

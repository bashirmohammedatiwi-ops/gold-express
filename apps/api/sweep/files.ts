/** الصورة والجدول اللذان يُرفعان بدل جسم مكتوب */
import sharp from "sharp";
import { ask, type Sent } from "./logins.ts";
import type { Operation } from "./paths.ts";
import { insider } from "./people.ts";

const background = "#888888";
const photo: Sent = {
  type: "image/jpeg",
  bytes: await sharp({ create: { width: 400, height: 300, channels: 3, background } })
    .jpeg()
    .toBuffer(),
};
const template = await ask(insider.staff, {
  method: "GET",
  url: "/api/openings/templates/merchants",
});
const sheet: Sent = { type: "application/octet-stream", bytes: template.rawPayload };

const TAKES_PHOTO = /\/(photos?|paper)(\/\{id\})?$/;
const TAKES_SHEET = /\/(files\/\{kind\}|reconciliations|file|shipment-uploads)$/;
/** المسار الذي لا وصف لجسمه يقبل ملفاً. فارغ إذا لم يكن كذلك */
export function fileFor({ method, path, body }: Operation): Sent | undefined {
  const isDescribed = body !== null && Object.keys(body).length > 0;
  if (method === "GET" || method === "DELETE" || isDescribed) return undefined;
  if (TAKES_PHOTO.test(path)) return photo;
  return TAKES_SHEET.test(path) ? sheet : undefined;
}

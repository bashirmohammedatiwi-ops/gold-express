/** صورة يرفعها التاجر من هاتفه، ويفتحها من يرى ما رُبطت به */
import {
  idParam,
  PHOTO_LIMITS,
  PHOTO_TYPES,
  photoFileQuery,
  photoSchema,
  photoSentQuery,
} from "@dahab/shared";
import type { FastifyReply } from "fastify";
import { actorOf, allow } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { removeOldPhotos } from "./old-photos.ts";
import { PhotosService } from "./photos.service.ts";

const HOUR = 3_600_000;
/** دقائق في متصفحه وحده، فلا تُحمّل من جديد كلما عاد إلى الصفحة */
const KEPT_IN_BROWSER = "private, max-age=300";

export const sendPhoto = (reply: FastifyReply, bytes: Buffer) =>
  reply.type("image/webp").header("cache-control", KEPT_IN_BROWSER).send(bytes);

export const photosModule: Module = {
  name: "photos",
  register(app, { db, photos: store, background }) {
    const service = new PhotosService(db, store);
    background.add({
      name: "old_photos",
      everyMs: HOUR,
      run: () => removeOldPhotos(db, store),
    });
    // الحد العام صغير، ومسار الرفع وحده يقبل حجم الصورة
    app.addContentTypeParser([...PHOTO_TYPES], { parseAs: "buffer" }, (_request, body, done) =>
      done(null, body),
    );

    app.post(
      "/api/merchant-app/photos",
      {
        // من ينشئ شحنة يصوّر بضاعتها قبل حفظها
        onRequest: allowMember("tickets.open", "claims.open", "money.use", "shipments.create"),
        bodyLimit: PHOTO_LIMITS.bytes,
        config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
        schema: { querystring: photoSentQuery, response: { 200: photoSchema } },
      },
      async (request) => {
        if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة");
        return service.receive(memberOf(request), request.body, request.query.takenAt);
      },
    );
    app.get(
      "/api/merchant-app/photos/:id",
      {
        // القاعدة تعطيه صور شحناته وطلباته وحدها
        onRequest: allowMember("shipments.read", "tickets.open", "claims.open", "money.use"),
        schema: { params: idParam, querystring: photoFileQuery },
      },
      async (request, reply) =>
        sendPhoto(
          reply,
          await service.openForMember(memberOf(request), request.params.id, request.query.size),
        ),
    );
    app.get(
      "/api/photos/:id",
      {
        onRequest: allow("tickets.work", "audit.read", "shipments.read", "merchants.write"),
        schema: { params: idParam, querystring: photoFileQuery },
      },
      async (request, reply) =>
        sendPhoto(
          reply,
          await service.openForStaff(actorOf(request), request.params.id, request.query.size),
        ),
    );
  },
};

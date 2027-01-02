/** ورقة التفعيل: نطبعها، ويوقّعها التاجر في الفرع، وتُحفظ صورتها دليلاً على حضوره */
import { formatDate } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { FastifyReply } from "fastify";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantActivations, photos } from "../../db/schema/index.ts";
import { sendFile } from "../../exports/exporter.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { inWorker, Turns } from "../../lib/turns.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { keepPhoto, photoHash } from "../photos/photo-files.ts";
import { activationAt, logActivation } from "./activation-view.ts";

const turns = new Turns(10, "طباعة كثيرة الآن. حاول بعد دقيقة");

const termsFor = (linksApp: boolean) => [
  "حضرت إلى الفرع ومعي هويتي، واخترت كلمة السر بنفسي على هاتفي ولم أعطها لأحد.",
  linksApp
    ? "ربطت تطبيق المصادقة بهاتفي. رمزه موافقة مني على تغيير حسابي ومالي، فلا أقرؤه لأحد."
    : "كلمة السر موافقة مني على تغيير حسابي ومالي. ولا أوافق من هاتفي على جهاز لم أدخل منه أنا.",
  "تتصل بي الإدارة العامة على الرقم المسجل في عقدي قبل أن يعمل الحساب كاملاً.",
];

export async function sendActivationPaper(
  reply: FastifyReply,
  db: Db,
  actor: Actor,
  { id, linksApp }: { id: number; linksApp: boolean },
) {
  const { merchantName, branchName, phone, contractPhone, startedAt } = await db.asActor(
    actor,
    (tx) => activationAt(tx, actor, id),
  );
  const data = {
    about: [
      ["رقم التفعيل", String(id)],
      ["التاجر", merchantName],
      ["الفرع", branchName],
      ["الرقم الذي يدخل به", phone],
      ...(contractPhone === phone ? [] : [["الرقم المسجل في عقده", contractPhone]]),
      ["اليوم", formatDate(startedAt)],
    ],
    terms: termsFor(linksApp),
  };
  const template = new URL("./activation-paper.typ", import.meta.url).href;
  const bytes = await turns.take(() =>
    inWorker(new URL("../../exports/typst.worker.ts", import.meta.url), { template, data }),
  );
  return sendFile(reply, { bytes, fileName: `تفعيل ${merchantName}.pdf` });
}

export class ActivationPapers {
  readonly #db: Db;
  readonly #store: FileStore;

  constructor(db: Db, store: FileStore) {
    this.#db = db;
    this.#store = store;
  }

  /** الرفض قبل أن نصغّر الصورة ونحفظها، ثم يُعاد الفحص مع التسجيل */
  async attach(actor: Actor, id: number, photo: Buffer, meta: RequestMeta) {
    const hash = photoHash(photo);
    await this.#db.asActor(actor, async (tx) => {
      assertWaitsForPaper(await activationAt(tx, actor, id));
      await elevated(tx, () => assertNewPhoto(tx, hash));
    });
    const files = await keepPhoto(this.#store, photo);
    return this.#db.asActor(actor, async (tx) => {
      const { merchantId } = await activationAt(tx, actor, id);
      await lockMerchantMoney(tx, merchantId);
      const activation = await activationAt(tx, actor, id);
      assertWaitsForPaper(activation);
      await elevated(tx, async () => {
        await assertNewPhoto(tx, hash);
        const { id: photoId } = onlyRow(
          await tx
            .insert(photos)
            .values({ ...files, hash, merchantId, userId: actor.id })
            .returning({ id: photos.id }),
        );
        await tx
          .update(merchantActivations)
          .set({ photoId, photoHash: hash, sentBy: actor.id, sentAt: new Date() })
          .where(eq(merchantActivations.id, id));
      });
      await logActivation(tx, meta, actor, activation, "activation.sent");
      return activationAt(tx, actor, id);
    });
  }
}

async function assertNewPhoto(tx: Tx, hash: string): Promise<void> {
  if ((await tx.$count(merchantActivations, eq(merchantActivations.photoHash, hash))) > 0) {
    throw invalidField("photo", "هذه الصورة مرفقة مع تفعيل آخر");
  }
}

function assertWaitsForPaper({ state }: { state: string }): void {
  if (state === "set_up") return;
  if (state === "started") {
    throw new AppError(409, "not_set_up", "لم يدخل التاجر بكلمته المؤقتة بعد");
  }
  if (state === "sent") throw new AppError(409, "already_sent", "الورقة عند الإدارة العامة");
  throw notFound("التفعيل");
}

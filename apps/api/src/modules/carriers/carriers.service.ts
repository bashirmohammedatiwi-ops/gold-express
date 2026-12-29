/** ملف الشركة كما تديره الإدارة: بياناتها وأسعارها وحدها وربطها، ومتى تعمل */
import {
  CARRIER_API_STATUSES,
  CARRIER_NEEDS,
  type CarrierFile,
  type CarrierRow,
  type carrierCreateBody,
  type carrierPricesBody,
  type carrierUpdateBody,
  speaksOurWords,
} from "@dahab/shared";
import { asc, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Config } from "../../config.ts";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { carrierPrices, carriers, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { encryptSecret } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { MerchantsService } from "../merchants/merchants.service.ts";
import { urlProblem } from "../webhooks/safe-post.ts";
import {
  type CarrierRecord,
  carrierOf,
  isWorking,
  lockCarrier,
  saveCarrier,
} from "./carrier-file.ts";
import { assertOffice, manages } from "./carrier-rights.ts";
import { saveMeanings } from "./carrier-statuses.ts";
import { fileOf, needsOf, pricesOf, rowsOf } from "./carrier-view.ts";
import { MEANINGS_OF } from "./link/systems.ts";

type CarrierConfig = Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL">;

export class CarriersService {
  readonly #db: Db;
  readonly #config: CarrierConfig;
  readonly #merchants: Pick<MerchantsService, "create">;

  constructor(db: Db, config: CarrierConfig, merchantsService: Pick<MerchantsService, "create">) {
    this.#db = db;
    this.#config = config;
    this.#merchants = merchantsService;
  }

  /** كل الشركات في صفحة واحدة: عددها عشرات لا آلاف */
  list(actor: Actor): Promise<{ items: CarrierRow[] }> {
    return this.#db.asActor(actor, async (tx) => {
      const all = await elevated(tx, () =>
        tx
          .select({ carrier: carriers, name: merchants.name })
          .from(carriers)
          .innerJoin(merchants, eq(merchants.id, carriers.merchantId))
          .orderBy(asc(carriers.merchantId)),
      );
      return {
        items: await rowsOf(
          tx,
          actor,
          all.map(({ carrier, name }) => ({ ...carrier, name })),
        ),
      };
    });
  }

  file(actor: Actor, id: number): Promise<CarrierFile> {
    return this.#db.asActor(actor, (tx) => fileOf(tx, actor, id));
  }

  /** حسابها حساب تاجر، فما ترسله إلينا شحنات تاجر بأسعار متفق عليها */
  async create(
    actor: Actor,
    { link, ...said }: z.output<typeof carrierCreateBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    assertOffice(manages(actor));
    const account = { ...said, address: null, goodsType: null, allowOpen: false };
    return this.#merchants.create(actor, account, meta, async (tx, id) => {
      await elevated(tx, () =>
        tx.insert(carriers).values({ merchantId: id, link, createdBy: actor.id }),
      );
      if (speaksOurWords(link)) await saveMeanings(tx, id, [...CARRIER_API_STATUSES]);
      await log(
        tx,
        actor,
        meta,
        "carrier.created",
        { merchantId: id, name: account.name },
        { after: { link } },
      );
    });
  }

  update(
    actor: Actor,
    id: number,
    input: z.output<typeof carrierUpdateBody>,
    meta: RequestMeta,
  ): Promise<CarrierFile> {
    assertOffice(manages(actor));
    const problem = input.baseUrl && urlProblem(input.baseUrl, this.#config.WEBHOOKS_LOCAL);
    if (problem) throw invalidField("baseUrl", problem);
    return this.#db.asActor(actor, async (tx) => {
      const before = await lockCarrier(tx, id);
      if (Object.keys(input).length === 0) return fileOf(tx, actor, id);
      const { secret, ...open } = input;
      const isElsewhere = input.baseUrl !== undefined && input.baseUrl !== before.baseUrl;
      if (isElsewhere && before.secret !== null && secret === undefined) {
        throw invalidField("secret", "اكتب المفتاح من جديد مع العنوان الجديد");
      }
      await saveCarrier(tx, id, {
        ...open,
        ...(isElsewhere && { newsCursor: null }),
        ...(secret !== undefined && {
          secret: encryptSecret(secret, this.#config.SECRETS_KEYS[0]),
          linkError: null,
        }),
      });
      if (input.system && input.system !== before.system) {
        await saveMeanings(tx, id, MEANINGS_OF[input.system]);
      }
      if (input.link && speaksOurWords(input.link) && !speaksOurWords(before.link)) {
        await saveMeanings(tx, id, [...CARRIER_API_STATUSES]);
      }
      const after = await carrierOf(tx, id);
      if (isWorking(after) && (await needsOf(tx, after)).length > 0) {
        throw new AppError(409, "carrier_setup", "تعمل الآن، فلا يبقى إعدادها ناقصاً. أوقفها أولاً");
      }
      const diff = changes(described(before), described(after)) ?? { before: {}, after: {} };
      if (secret !== undefined) diff.after.secret = "مفتاح جديد";
      if (Object.keys(diff.after).length > 0) {
        await log(tx, actor, meta, "carrier.updated", after, diff);
      }
      return fileOf(tx, actor, id);
    });
  }

  /** الأسعار الجديدة لما يدخل القائمة بعدها. ما خرج إليها بسعره يبقى به */
  setPrices(
    actor: Actor,
    id: number,
    { prices }: z.output<typeof carrierPricesBody>,
    meta: RequestMeta,
  ): Promise<CarrierFile> {
    assertOffice(manages(actor));
    return this.#db.asActor(actor, async (tx) => {
      const carrier = await lockCarrier(tx, id);
      if (isWorking(carrier) && prices.length === 0) {
        throw new AppError(409, "carrier_setup", "تعمل الآن، فأبقِ سعر محافظة واحدة على الأقل");
      }
      const before = await pricesOf(tx, id);
      await elevated(tx, async () => {
        await tx.delete(carrierPrices).where(eq(carrierPrices.carrierId, id));
        if (prices.length === 0) return;
        await tx.insert(carrierPrices).values(prices.map((price) => ({ ...price, carrierId: id })));
      });
      await log(tx, actor, meta, "carrier.priced", carrier, {
        before: Object.fromEntries(before.map(pricedAs)),
        after: Object.fromEntries(prices.map(pricedAs)),
      });
      return fileOf(tx, actor, id);
    });
  }

  start(actor: Actor, id: number, meta: RequestMeta): Promise<CarrierFile> {
    assertOffice(manages(actor));
    return this.#db.asActor(actor, async (tx) => {
      const carrier = await lockCarrier(tx, id);
      const [missing] = await needsOf(tx, carrier);
      if (missing) {
        throw new AppError(409, "carrier_setup", `بقي قبل أن تعمل: ${CARRIER_NEEDS[missing]}`);
      }
      if (!isWorking(carrier)) {
        await saveCarrier(tx, id, { startedAt: carrier.startedAt ?? new Date(), stoppedAt: null });
        await log(tx, actor, meta, "carrier.started", carrier, {});
      }
      return fileOf(tx, actor, id);
    });
  }

  /** لا جديد إليها. ما بعهدتها يكمل طريقه وأخباره تُقرأ */
  stop(actor: Actor, id: number, meta: RequestMeta): Promise<CarrierFile> {
    assertOffice(manages(actor));
    return this.#db.asActor(actor, async (tx) => {
      const carrier = await lockCarrier(tx, id);
      if (isWorking(carrier)) {
        await saveCarrier(tx, id, { stoppedAt: new Date() });
        await log(tx, actor, meta, "carrier.stopped", carrier, {});
      }
      return fileOf(tx, actor, id);
    });
  }
}

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action:
    | "carrier.created"
    | "carrier.updated"
    | "carrier.priced"
    | "carrier.started"
    | "carrier.stopped",
  { merchantId, name }: Pick<CarrierRecord, "merchantId" | "name">,
  diff: { before?: Record<string, unknown>; after?: Record<string, unknown> },
) => writeAudit(tx, meta, { actor, action, entity: { id: merchantId, label: name }, ...diff });

/** للسجل. المفتاح لا يُكتب فيه */
const described = ({ link, system, baseUrl, debtCeiling }: CarrierRecord) => ({
  ...{ link, system, baseUrl, debtCeiling },
});
const pricedAs = (price: z.output<typeof carrierPricesBody>["prices"][number]) =>
  [
    price.governorate,
    [price.centerFee, price.edgeFee, price.returnFee, price.isRouted ? "تلقائي" : "يدوي"].join(
      " / ",
    ),
  ] as const;

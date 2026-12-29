/** طلب وصل من رابط الاستقبال: يُحفظ أولاً كما وصل، ثم تُنشأ شحنته إذا عُرفت حقوله */
import {
  API_ERRORS,
  type ApiShipmentInput,
  formatMoney,
  readOrder,
  type SentOrder,
  type UploadedShipment,
  valueAt,
} from "@dahab/shared";
import { and, asc, eq, gt, isNotNull, isNull, ne, or } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { type Db, onlyRow } from "../../../db/client.ts";
import { intakeOrders } from "../../../db/schema/index.ts";
import { metaOf } from "../../../http/guards.ts";
import { AppError } from "../../../lib/errors.ts";
import type { KeyAuth } from "../../merchant-keys/key-auth.ts";
import { countCreated } from "../../merchant-keys/unusual-use.ts";
import { ApiProblem, asProblem } from "../api-problem.ts";
import type { ApiShipments } from "../api-shipments.ts";
import { findIntake } from "./intake-view.ts";

/** لم تُنشأ شحناتها. بعدها نطلب من النظام أن ينتظر حتى يفتح صاحبه الصفحة */
const MOST_WAITING = 1000;
/** نقرؤها دفعة بعد دفعة */
const AT_A_TIME = 100;
const AT_ONCE = 4;

type Order = Pick<typeof intakeOrders.$inferSelect, "id" | "sent">;
type Fields = NonNullable<Awaited<ReturnType<typeof findIntake>>>;

export class OrderTaker {
  readonly #db: Db;
  readonly #shipmentsOf: (auth: KeyAuth) => ApiShipments;

  constructor(db: Db, shipmentsOf: (auth: KeyAuth) => ApiShipments) {
    this.#db = db;
    this.#shipmentsOf = shipmentsOf;
  }

  /** رقم الشحنة، أو null إذا بقي الطلب ينتظر صاحبه */
  async take(auth: KeyAuth, sent: SentOrder, request: FastifyRequest): Promise<string | null> {
    const keyId = auth.member.id;
    const { intake, order } = await this.#db.asSystem(async (tx) => {
      const isOpen = and(eq(intakeOrders.keyId, keyId), isNull(intakeOrders.number));
      if ((await tx.$count(intakeOrders, isOpen)) >= MOST_WAITING) {
        throw new ApiProblem(429, "busy");
      }
      const [saved] = await tx.insert(intakeOrders).values({ keyId, sent }).returning();
      return { intake: await findIntake(tx, keyId), order: onlyRow(saved ? [saved] : []) };
    });
    return intake ? this.#create(auth, intake, order, request) : null;
  }

  /** ما بقي بعد أن طابق الحقول أو أصلح ما منعه. الأقدم أولاً */
  async takeWaiting(auth: KeyAuth, request: FastifyRequest): Promise<void> {
    const intake = await this.#db.asSystem((tx) => findIntake(tx, auth.member.id));
    if (!intake) return;
    // كل دفعة بعد آخر رقم قبلها، فلا يحجب ما نرفضه ما بعده
    let last = 0;
    for (;;) {
      const orders = await this.#waitingAfter(auth.member.id, last);
      last = orders.at(-1)?.id ?? last;
      const isEnd = orders.length < AT_A_TIME;
      const work = async () => {
        for (let next = orders.shift(); next; next = orders.shift()) {
          await this.#create(auth, intake, next, request);
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
      if (isEnd) return;
    }
  }

  #waitingAfter(keyId: number, last: number): Promise<Order[]> {
    return this.#db.asSystem((tx) =>
      tx
        .select({ id: intakeOrders.id, sent: intakeOrders.sent })
        .from(intakeOrders)
        .where(
          and(
            eq(intakeOrders.keyId, keyId),
            isNull(intakeOrders.number),
            gt(intakeOrders.id, last),
          ),
        )
        .orderBy(asc(intakeOrders.id))
        .limit(AT_A_TIME),
    );
  }

  async #create(
    auth: KeyAuth,
    { paths, inThousands }: Fields,
    { id, sent }: Order,
    request: FastifyRequest,
  ): Promise<string | null> {
    if (paths === null) return null;
    const { shipment, problem } = readOrder(sent, paths, inThousands);
    const reference = valueAt(sent, paths.reference)?.slice(0, 60).toWellFormed() ?? null;
    if (!shipment) return this.#keep(id, auth, { reference, problem });
    try {
      const made = await this.#shipmentsOf(auth).create(
        auth.member,
        inputOf(shipment),
        metaOf(request),
      );
      const { number, cod_amount } = made.shipment;
      // طلب أُعيد لا يغيّر شحنته، فيعرف صاحبه أن مبلغه عندنا هو الأول
      const problem =
        cod_amount === shipment.codAmount
          ? null
          : `أُعيد بمبلغ ${formatMoney(shipment.codAmount)}، وشحنته ${number} بمبلغ ${formatMoney(cod_amount)}`;
      await this.#keep(id, auth, { reference, problem, number });
      if (made.isNew) await countCreated(this.#db, auth.member, 1);
      return number;
    } catch (error) {
      const text =
        error instanceof AppError ? error.message : API_ERRORS[asProblem(error, request).code].ar;
      return this.#keep(id, auth, { reference, problem: text });
    }
  }

  /** الطلب نفسه إذا أُعيد يحل محل ما سبقه، فلا يتكرر السبب عند صاحبه */
  async #keep(
    id: number,
    { member }: KeyAuth,
    now: { reference: string | null; problem: string | null; number?: string },
  ): Promise<null> {
    await this.#db.asSystem(async (tx) => {
      await tx.update(intakeOrders).set(now).where(eq(intakeOrders.id, id));
      if (now.reference === null) return;
      const isSame = and(
        eq(intakeOrders.keyId, member.id),
        eq(intakeOrders.reference, now.reference),
        ne(intakeOrders.id, id),
        or(isNull(intakeOrders.number), isNotNull(intakeOrders.problem)),
      );
      await tx.delete(intakeOrders).where(isSame);
    });
    return null;
  }
}

const inputOf = ({ governorate, ...shipment }: UploadedShipment): ApiShipmentInput => ({
  ...{ reference: shipment.reference ?? "", store_id: null },
  ...{ name: shipment.recipientName, phone: shipment.recipientPhone },
  ...{ phone2: shipment.recipientPhone2, province: governorate, area: shipment.area },
  ...{ area_id: null, address: shipment.address, cod_amount: shipment.codAmount },
  ...{ declared_value: shipment.declaredValue, pieces: shipment.pieces },
  ...{ description: shipment.description, notes: shipment.notes, location: null },
});

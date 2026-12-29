/** شحنات تنشئها المشاهد لنفسها. ما في المخزن وعند المندوبين من الشحنات العشوائية عدده من ساعة التشغيل */
import { type Governorate, shipmentCreateBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { followDays } from "../../modules/courier-days/courier-days.service.ts";
import { followManifests } from "../../modules/manifests/follow-manifests.ts";
import { followMoney } from "../../modules/money/shipment-money.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { ShipmentWriter } from "../../modules/shipments/shipment-writer.service.ts";
import { actorFrom } from "./actors.ts";
import { addDemoUser, type DemoCompany, type DemoUser } from "./company.ts";
import { demoEvents } from "./demo-events.ts";

export interface ParcelLine {
  name: string;
  phone: string;
  area: string;
  address: string;
  amount: number;
}
export interface Sender {
  merchantId: number;
  storeId: number | null;
}
interface Place {
  governorate: Governorate;
  areaId: number | undefined;
}

const NAMES = ["ضحى سالم", "كرار حيدر", "بتول ناصر", "عباس جبار", "رغد صباح", "منتظر علي"];
const AREAS = ["المركز", "حي الجامعة"];
const ADDRESSES = ["قرب الفرن", "خلف الملعب", "مقابل المدرسة", "شارع السوق", "قرب المستوصف"];
const nth = <T>(list: readonly [T, ...T[]] | T[], n: number): T => list[n % list.length] as T;

export class DemoParcels {
  readonly #manager: Actor;
  readonly #areas: Map<string, number>;
  readonly #writer: ShipmentWriter;
  readonly #operations: OperationsService;
  /** بلا متاجر، فلا يُسأل عن متجر الشحنة */
  readonly #merchantIds: number[];
  /** يحمل ما خرج من شحنات المشاهد. يومه جديد، فلا يمنعه أمس لم يُقفل */
  readonly courier: DemoUser;
  #count = 0;

  private constructor(
    db: Db,
    manager: Actor,
    courier: DemoUser,
    areaIds: Map<string, number>,
    merchantIds: number[],
  ) {
    const events = demoEvents();
    // أول مسح يفتح يوم المندوب
    events.onShipment(followDays);
    events.onShipment(followManifests);
    events.onShipment(followMoney);
    this.#writer = new ShipmentWriter(db, events);
    this.#operations = new OperationsService(db, events);
    this.#manager = manager;
    this.courier = courier;
    this.#areas = areaIds;
    this.#merchantIds = merchantIds;
  }

  static async in(
    db: Db,
    { people, najaf }: DemoCompany,
    merchantIds: number[],
    password: string,
  ): Promise<DemoParcels> {
    const passwordHash = await hashPassword(password);
    const courier = await db.asSystem((tx) =>
      addDemoUser(tx, {
        ...{ fullName: "جعفر ستار الزيدي", phone: "07790009001", role: "courier" },
        ...{ scope: "branch", branchId: najaf.id, passwordHash },
      }),
    );
    const found = await db.asSystem((tx) =>
      tx
        .select({ id: areas.id, name: areas.name })
        .from(areas)
        .where(and(eq(areas.governorate, "najaf"), eq(areas.isActive, true))),
    );
    const areaIds = new Map(found.map(({ id, name }) => [name, id]));
    return new DemoParcels(db, actorFrom(people.najafManager), courier, areaIds, merchantIds);
  }

  async create(
    { merchantId, storeId }: Sender,
    line: ParcelLine,
    to: Place = { governorate: "najaf", areaId: this.#areas.get(line.area) },
  ): Promise<string> {
    const { number } = await this.#writer.create(
      this.#manager,
      shipmentCreateBody.parse({
        ...{ requestId: crypto.randomUUID(), merchantId, storeId, ...to },
        address: line.address,
        ...{ recipientName: line.name, recipientPhone: line.phone, recipientPhone2: null },
        ...{ codAmount: line.amount, declaredValue: line.amount === 0 ? 40_000 : null },
        ...{ reference: null, pieces: 1, description: "ملابس", notes: null, allowOpen: true },
      }),
    );
    return number;
  }

  /** دخلت المخزن الآن. وبلا مرسل محدد تتوزع على تجار الفرع الذين بلا متاجر */
  async stored(count: number, sender?: Sender, to?: Place): Promise<string[]> {
    const numbers: string[] = [];
    for (let i = 0; i < count; i++) {
      const n = this.#count++;
      const from = sender ?? { merchantId: nth(this.#merchantIds, n), storeId: null };
      const line = {
        ...{ name: nth(NAMES, n), phone: `077055505${String(n).padStart(2, "0")}` },
        ...{ area: nth(AREAS, n), address: nth(ADDRESSES, n), amount: 25_000 + (n % 9) * 5000 },
      };
      const number = await this.create(from, line, to);
      await this.#perform(number, "warehouse_in");
      numbers.push(number);
    }
    return numbers;
  }

  /** خرجت الآن مع مندوب المشاهد */
  async out(count: number, sender?: Sender): Promise<string[]> {
    const numbers = await this.stored(count, sender);
    for (const number of numbers) await this.sendOut(number, this.courier);
    return numbers;
  }

  async bringIn(number: string): Promise<void> {
    await this.#perform(number, "warehouse_in");
  }

  async sendOut(number: string, courier: DemoUser): Promise<void> {
    await this.#perform(number, "go_out", courier.id);
  }

  /** سلّمها هذا المندوب وقبض مبلغها */
  async deliver(number: string, courier: DemoUser): Promise<void> {
    await this.#operations.perform(actorFrom(courier), number, {
      ...{ requestId: crypto.randomUUID(), operation: "deliver" },
    });
  }

  async #perform(
    number: string,
    operation: "warehouse_in" | "go_out",
    courierId?: string,
  ): Promise<void> {
    const requestId = crypto.randomUUID();
    await this.#operations.perform(this.#manager, number, { requestId, operation, courierId });
  }
}

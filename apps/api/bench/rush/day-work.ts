/**
 * يوم عمل كامل في وقت واحد: الإدخال من كل باب، والمخزن، والتوصيل وتسليم النقد، ومن يقرأ معهم.
 * في اليوم الحقيقي يتبع بعضها بعضاً. وهنا معاً بسرعة ساعة الذروة، فهو أصعب منه
 */
import { randomInt, randomUUID } from "node:crypto";
import { NOTES } from "@dahab/shared";
import { PORTAL_ORIGIN } from "../bench-config.ts";
import { OPEN, PAGE } from "../harness.ts";
import { order } from "../link.ts";
import type { DayBranch, DayPeople, Load } from "./day-people.ts";
import type { Job } from "./pace.ts";
import { asStaff, type Parcel } from "./people.ts";
import type { Ask, Servers } from "./servers.ts";
import type { Saved } from "./work.ts";

export interface DaySaved extends Saved {
  /** ما عدّه المحاسبون أمام المندوبين، بالدينار */
  counted: number;
}
/** من يُحمّلون في اللحظة نفسها. لو قلّوا لاجتمع العمل في فروع قليلة، ولو كثروا لتأخر أول إقفال */
const LOADING = 40;
const WRITE = 300;
const SCAN = 200;
const FILE = 3000;
const MONTH = "from=today-29&to=today";

const anyOf = <T>(items: readonly T[]): T => items[randomInt(items.length)] as T;
const asMember = (cookie: string) => ({
  origin: PORTAL_ORIGIN,
  cookie: `dahab_merchant=${cookie}`,
});
/** أوراق مجموعها هذا المبلغ */
export function notesOf(total: number): Record<string, number> {
  let rest = total;
  const notes: Record<string, number> = {};
  for (const note of NOTES) {
    notes[note] = Math.floor(rest / note);
    rest %= note;
  }
  return notes;
}

/** ما يكتبه موظف أو تاجر في نموذج */
export const shipmentForm = ({ area, storeId }: DayBranch) => ({
  ...{ requestId: randomUUID(), storeId, reference: randomUUID() },
  ...{ recipientName: "زبون", recipientPhone: `0770${randomInt(1_000_000, 9_999_999)}` },
  ...{ recipientPhone2: null, governorate: area.governorate, areaId: area.id },
  ...{ address: "قرب المدرسة", codAmount: 45_000, declaredValue: null, pieces: 1 },
  ...{ description: null, notes: null, allowOpen: true },
});

export class DayWork {
  readonly #servers: Pick<Servers, "ask">;
  readonly #people: DayPeople;
  readonly #saved: DaySaved;
  /** عمل يتبع غيره ولا موعد له: يُقفل يوم المندوب بعد آخر تسليم */
  readonly #after: (name: string, target: number, run: () => Promise<string | null>) => void;
  readonly #receiving = new Map<number, number>();
  readonly #loading: { load: Load; sessionId: number; parcels: Parcel[] }[] = [];
  readonly #onRoad: { load: Load; parcel: Parcel }[] = [];
  #turn = 0;

  constructor(
    servers: Pick<Servers, "ask">,
    people: DayPeople,
    saved: DaySaved,
    after: (name: string, target: number, run: () => Promise<string | null>) => void,
  ) {
    this.#servers = servers;
    this.#people = people;
    this.#saved = saved;
    this.#after = after;
  }

  /** كل مخزن يفتح إدخاله، وأول المندوبين يبدأ تحميلهم */
  async open(): Promise<void> {
    for (const { id, store } of this.#people.branches)
      this.#receiving.set(id, await this.#openSession(store, { kind: "receive", branchId: id }));
    for (let i = 0; i < LOADING; i++) await this.#loadNext();
  }

  async #openSession(cookie: string, payload: object): Promise<number> {
    const { status, body } = await this.#servers.ask({
      ...{ method: "POST", path: "/api/scan-sessions", headers: asStaff(cookie), payload },
    });
    if (status >= 400) throw new Error(body);
    return JSON.parse(body).id;
  }

  async #loadNext(): Promise<void> {
    const load = this.#people.loads.shift();
    if (!load) return;
    const { branch, courierId } = load;
    const what = { kind: "go_out", branchId: branch.id, courierId };
    const sessionId = await this.#openSession(branch.store, what);
    this.#loading.push({ load, sessionId, parcels: [...load.parcels] });
  }

  /** يرجع الجواب إذا قُبل، وإلا سبب الرفض */
  async #post(path: string, headers: Ask["headers"], payload: object) {
    const { status, body } = await this.#servers.ask({ method: "POST", path, headers, payload });
    if (status >= 400) return { refused: `${status} ${body.slice(0, 200)}` };
    return { refused: null, answer: JSON.parse(body) };
  }

  async #scan(sessionId: number, cookie: string, code: string): Promise<string | null> {
    const path = `/api/scan-sessions/${sessionId}/scans`;
    const made = await this.#post(path, asStaff(cookie), { requestId: randomUUID(), code });
    if (made.refused) return made.refused;
    return made.answer.scan.ok ? null : made.answer.scan.message;
  }

  /** كل فرع بدوره، حتى ينتهي ما بيد الجميع */
  receive = () => {
    const { branches } = this.#people;
    const branch = branches[this.#turn++ % branches.length];
    const code = branch?.toReceive.pop();
    if (!branch || !code) return undefined;
    return this.#scan(this.#receiving.get(branch.id) ?? 0, branch.store, code).then((refused) => {
      if (!refused) this.#saved.scans.push(code);
      return refused;
    });
  };

  goOut = () => {
    const at = this.#loading.findIndex(({ parcels }) => parcels.length > 0);
    // الأول ينتقل إلى آخر الدور، فيُحمَّلون معاً
    const [one] = at < 0 ? [] : this.#loading.splice(at, 1);
    const parcel = one?.parcels.pop();
    if (!one || !parcel) return undefined;
    if (one.parcels.length > 0) this.#loading.push(one);
    else void this.#loadNext();
    return this.#scan(one.sessionId, one.load.branch.store, parcel.number).then((refused) => {
      if (!refused) this.#onRoad.push({ load: one.load, parcel });
      return refused;
    });
  };

  deliver = () => {
    const next = this.#onRoad.shift();
    return next && this.#deliver(next.load, next.parcel);
  };

  async #deliver(load: Load, parcel: Parcel): Promise<string | null> {
    const now = new Date().toISOString();
    const result = {
      ...{ requestId: randomUUID(), number: parcel.number, result: "deliver" },
      ...{ at: now, knownAt: now, collected: parcel.amount },
    };
    const sent = { sentAt: now, results: [result] };
    const made = await this.#post("/api/courier-app/results", asStaff(load.courier), sent);
    if (made.refused) return made.refused;
    const [{ outcome, message }] = made.answer;
    if (outcome !== "saved") return message;
    this.#saved.delivered.push(parcel);
    load.cash += parcel.amount;
    load.left -= 1;
    if (load.left === 0) this.#after("الشاهد يُقفل يوم المندوب", WRITE, () => this.#close(load));
    return null;
  }

  /** آخر النهار: يومه يُقفل، ثم يُعدّ نقده */
  async #close({ branch, courierId, courier, cash }: Load): Promise<string | null> {
    const path = `/api/couriers/${courierId}`;
    const closed = await this.#post(`${path}/day/close`, asStaff(branch.manager), {
      ...{ note: null, kept: 0 },
    });
    if (closed.refused) return closed.refused;
    this.#after("المحاسب يعدّ نقده", WRITE, async () => {
      const notes = notesOf(cash);
      const { refused, answer } = await this.#post(`${path}/cash-counts`, asStaff(branch.cashier), {
        notes,
      });
      if (refused) return refused;
      // له عمولة من نقده، فما عُدّ غير ما ينتظره النظام. والمندوب يوافق
      if (!answer.closedAt) {
        const agreed = await this.#post(
          `/api/cash-closings/${answer.id}/answer`,
          asStaff(courier),
          { answer: "agreed" },
        );
        if (agreed.refused) return agreed.refused;
      }
      this.#saved.counted += cash;
      return null;
    });
    return null;
  }

  #create = async (path: string, headers: Ask["headers"], payload: { reference: string }) => {
    const { refused } = await this.#post(path, headers, payload);
    if (!refused) this.#saved.orders.push(payload.reference);
    return refused;
  };
  jobs(load: number): Job[] {
    const { company, region, branches, tracked } = this.#people;
    const read = (ask: () => Ask) => async () => {
      const { status, body } = await this.#servers.ask(ask());
      return status === 200 ? null : `${status} ${body.slice(0, 200)}`;
    };
    const get = (path: string, headers: Ask["headers"]): Ask => ({ method: "GET", path, headers });
    const staff = (cookie: string, ...paths: string[]) =>
      read(() => get(`/api/${anyOf(paths)}`, asStaff(cookie)));
    const inBranch = (ask: (branch: DayBranch) => Ask) => read(() => ask(anyOf(branches)));
    const manager = (path: (branch: DayBranch) => string) =>
      inBranch((branch) => get(`/api/${path(branch)}`, asStaff(branch.manager)));
    const withKey = ({ secret }: DayBranch) => ({ authorization: `Bearer ${secret}` });
    const merchant = (...paths: string[]) =>
      inBranch((branch) => get(`/api/merchant-app/${anyOf(paths)}`, asMember(branch.merchant)));
    // أرقام التاجر الكبير في القاعدة كتبها fill.ts بغير شكل أرقامنا، فلا تُفتح بها صفحة
    const numbers = this.#people.loads
      .flatMap(({ parcels }) => parcels.map((p) => p.number))
      .filter((number) => !number.startsWith("BIG"));
    const couriers = this.#people.loads.map(({ courier }) => courier);

    const jobs: Job[] = [
      {
        ...{ name: "نظام تاجر ينشئ شحنة", perSecond: 3, target: WRITE },
        run: () => {
          const payload = { ...order(), cod_amount: 45_000 };
          return this.#create("/v1/shipments", withKey(anyOf(branches)), payload);
        },
      },
      {
        ...{ name: "تاجر ينشئ من بوابته", perSecond: 1.5, target: WRITE },
        run: () => {
          const branch = anyOf(branches);
          const payload = { ...shipmentForm(branch), goods: [] };
          return this.#create("/api/merchant-app/shipments", asMember(branch.merchant), payload);
        },
      },
      {
        ...{ name: "موظف الإدخال يكتب شحنة", perSecond: 1.5, target: WRITE },
        run: () => {
          const branch = anyOf(branches);
          const payload = { ...shipmentForm(branch), merchantId: branch.merchantId };
          return this.#create("/api/shipments", asStaff(branch.store), payload);
        },
      },
      { name: "مسح دخول المخزن", perSecond: 19, target: SCAN, run: this.receive },
      { name: "مسح خروج مع المندوب", perSecond: 6, target: SCAN, run: this.goOut },
      { name: "المندوب يسلّم ويقبض", perSecond: 6, target: WRITE, run: this.deliver },
      {
        ...{ name: "الزبون يفتح صفحته", perSecond: 15, target: OPEN },
        run: read(() => get(`/api/track/${anyOf(tracked)}`, {})),
      },
      {
        ...{ name: "بحث برقم شحنة", perSecond: 7.5, target: OPEN },
        run: manager(() => `shipments?q=${anyOf(numbers)}`),
      },
      {
        ...{ name: "فتح شحنة", perSecond: 3, target: OPEN },
        run: staff(company, ...numbers.slice(0, 2000).map((number) => `shipments/${number}`)),
      },
      {
        ...{ name: "آخر شحنات الفرع", perSecond: 5, target: PAGE },
        run: manager(() => "shipments"),
      },
      {
        ...{ name: "نظام تاجر يقرأ ما حدث", perSecond: 5, target: WRITE },
        run: inBranch((branch) => get("/v1/events", withKey(branch))),
      },
      {
        ...{ name: "الرئيسية، فرع", perSecond: 2.5, target: PAGE },
        run: manager(({ id }) => `overview?branchId=${id}`),
      },
      {
        ...{ name: "قائمة المندوب", perSecond: 2.5, target: OPEN },
        run: read(() => get("/api/courier-app/day", asStaff(anyOf(couriers)))),
      },
      {
        ...{ name: "بوابة التاجر: طلباته وماله", perSecond: 5, target: OPEN },
        run: merchant("shipments?view=running", "shipment-counts", "money", "notices/unread"),
      },
      {
        ...{ name: "نقد المندوبين أمام المحاسب", perSecond: 1, target: PAGE },
        run: inBranch(({ id, cashier }) => get(`/api/cash-desk?branchId=${id}`, asStaff(cashier))),
      },
      {
        ...{ name: "قضايا وتذاكر ومتابعة", perSecond: 2, target: PAGE },
        run: manager(() => anyOf(["tickets", "cases?view=working", "follow-ups", "case-counts"])),
      },
      {
        ...{ name: "الرئيسية، كل الشركة", perSecond: 0.25, target: PAGE },
        run: staff(company, "overview"),
      },
      {
        ...{ name: "تقرير شهر، فرع", perSecond: 0.5, target: PAGE },
        run: manager(() => `reports/${anyOf(BRANCH_REPORTS)}`),
      },
      {
        ...{ name: "تقرير شهر، إقليم", perSecond: 0.05, target: PAGE },
        run: staff(region, ...COMPANY_REPORTS.map((path) => `reports/${path}`)),
      },
      {
        ...{ name: "تقرير شهر، كل الشركة", perSecond: 0.05, target: PAGE },
        run: staff(company, ...COMPANY_REPORTS.map((path) => `reports/${path}`)),
      },
      {
        ...{ name: "تنزيل متأخرات فرع", perSecond: 0.1, target: FILE },
        run: manager(() => "exports/report-stuck?format=xlsx"),
      },
    ];
    return jobs.map((job) => ({ ...job, perSecond: job.perSecond * load }));
  }
}

const COMPANY_REPORTS = [
  `entered?${MONTH}&by=branch`,
  `staff?${MONTH}`,
  `couriers?${MONTH}`,
  `outcomes?${MONTH}&basis=created`,
  "stuck?by=branch",
];
const BRANCH_REPORTS = [...COMPANY_REPORTS, `repeated?${MONTH}`, `entered?${MONTH}&by=merchant`];

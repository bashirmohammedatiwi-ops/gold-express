/**
 * ما يستطيعه النموذج في محادثة واحدة: يقرأ بصلاحية من يكلمه، ويجهز بطاقة، ويوصل إلى موظف.
 * لا أداة تنفذ تغييراً أو تمس المال. كل ما يخرج منها محفوظ ليُفحص به كلامه بعدها.
 */

import { randomUUID } from "node:crypto";
import {
  ASKED_KINDS,
  ASSISTANT_SCREEN_CODES,
  type AskedKind,
  type AssistantFact,
  type AssistantScreen,
  CHANGES,
  formatDate,
  formatMoney,
  memberCan,
  type OwnShipment,
  type OwnShipmentSummary,
  ownChangeBody,
  TICKET_TOPIC_CODES,
  type TicketTopic,
  toLatinDigits,
} from "@dahab/shared";
import { z } from "zod";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import type { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import type { OwnShipmentsReader } from "../merchant-shipments/own-shipments.reader.ts";
import type { NewAssistantChange } from "./assistant-changes.ts";
import type { EmployeeDesk } from "./employee-desk.ts";
import type { Tool } from "./model/language-model.ts";

const MOST_FOUND = 5;

const INPUTS = {
  find_shipments: z.object({ query: z.string() }),
  show_shipment: z.object({ number: z.string() }),
  prepare_change: z.object({
    number: z.string(),
    kind: z.enum(ASKED_KINDS as [AskedKind, ...AskedKind[]]),
    value: z.string().nullable(),
  }),
  open_screen: z.object({
    screen: z.enum(ASSISTANT_SCREEN_CODES as [AssistantScreen, ...AssistantScreen[]]),
    number: z.string().nullable(),
  }),
  show_money: z.object({}),
  call_employee: z.object({
    topic: z.enum(TICKET_TOPIC_CODES),
    number: z.string().nullable(),
    summary: z.string(),
  }),
};
type ToolName = keyof typeof INPUTS;
const ABOUT: Record<ToolName, string> = {
  find_shipments: "يبحث في شحنات هذا التاجر برقم الشحنة أو اسم الزبون أو هاتفه.",
  show_shipment: "حال شحنة وما يمكن تغييره فيها. تظهر بطاقتها للتاجر تحت كلامك.",
  prepare_change: "يجهز بطاقة تغيير يؤكدها التاجر. لا ينفذ شيئاً.",
  open_screen: "زر يفتح للتاجر شاشة يكمل فيها بنفسه: المبلغ، أو تعديل ما لم نستلمه، أو ماله.",
  show_money: "ما يستطيع سحبه الآن وما ينتظره.",
  call_employee: "يوصل الطلب إلى موظف. summary جملة واحدة بما يريده التاجر.",
};
export const CHAT_TOOLS: readonly Tool[] = (Object.keys(INPUTS) as ToolName[]).map((name) => ({
  name,
  about: ABOUT[name],
  input: INPUTS[name],
}));

interface Services {
  shipments: Pick<OwnShipmentsReader, "list" | "get">;
  money: Pick<OwnMoneyService, "get">;
  desk: EmployeeDesk;
}

const factOf = (fact: Partial<AssistantFact>): AssistantFact => ({
  shipment: null,
  opens: null,
  ticketId: null,
  ...fact,
});

export class ChatTools {
  readonly facts: AssistantFact[] = [];
  readonly changes: NewAssistantChange[] = [];
  /** كل ما قرأه النموذج من النظام */
  readonly read: string[] = [];
  readonly #services: Services;
  readonly #member: Member;
  /** كلام التاجر كما كتبه، يقرؤه الموظف بجانب الملخص */
  readonly #words: string;
  readonly #stoppedKinds: readonly AskedKind[];

  constructor(
    services: Services,
    member: Member,
    { words, stoppedKinds }: { words: string; stoppedKinds: readonly AskedKind[] },
  ) {
    this.#services = services;
    this.#member = member;
    this.#words = words;
    this.#stoppedKinds = stoppedKinds;
  }

  /** خطأ القاعدة جواب للنموذج، ليقوله للتاجر أو يصححه. غيره يوقف المحادثة */
  async use(name: string, input: unknown): Promise<string> {
    const result = await this.#run(name, input).catch((error: unknown) => {
      if (error instanceof AppError) return { problem: error.message };
      throw error;
    });
    const text = JSON.stringify(result);
    this.read.push(text);
    return text;
  }

  async #run(name: string, input: unknown): Promise<object> {
    switch (name) {
      case "find_shipments":
        return this.#find(INPUTS.find_shipments.parse(input));
      case "show_shipment":
        return this.#show(INPUTS.show_shipment.parse(input));
      case "prepare_change":
        return this.#prepare(INPUTS.prepare_change.parse(input));
      case "open_screen":
        return this.#open(INPUTS.open_screen.parse(input));
      case "show_money":
        return this.#money();
      case "call_employee":
        return this.callEmployee(INPUTS.call_employee.parse(input));
      default:
        return { problem: "لا توجد هذه الأداة" };
    }
  }

  async #find({ query }: { query: string }) {
    this.#assertReads();
    const { items } = await this.#services.shipments.list(this.#member, {
      q: query,
      view: "running",
    });
    return {
      found: items.slice(0, MOST_FOUND).map(described),
      more: items.length > MOST_FOUND,
    };
  }

  async #show({ number }: { number: string }) {
    const shipment = await this.#shipment(number);
    this.#showCard(shipment);
    return { ...described(shipment), ...whatMayChange(shipment) };
  }

  async #prepare({ number: asked, kind, value }: z.infer<typeof INPUTS.prepare_change>) {
    const shipment = await this.#shipment(asked);
    const { number } = shipment;
    if (shipment.mayEdit) {
      this.#openFor("edit", number);
      return { problem: "لم نستلمها بعد، فيعدلها التاجر من شاشتها. فتحناها له" };
    }
    const wanted = ownChangeBody.safeParse({ requestId: randomUUID(), reason: null, kind, value });
    if (!wanted.success) return { problem: wanted.error.issues[0]?.message ?? "القيمة غير صحيحة" };
    const { options, dates } = shipment;
    const option = options.find((one) => one.kind === kind);
    if (!option) return { problem: "ليست لديه صلاحية هذا التغيير" };
    if (this.#stoppedKinds.includes(kind)) {
      return { problem: `«${CHANGES[kind]}» يطلبه من زر «طلب تغيير» في صفحة الشحنة` };
    }
    if (option.way === "no") return { problem: option.why };
    const after = wanted.data.value;
    if (kind === "date" && isOutside(after, dates)) {
      const until = dates.until && formatDate(dates.until);
      return { problem: `الموعد من ${formatDate(dates.from)} إلى ${until}` };
    }
    const before = valueNow(kind, shipment);
    if (after !== null && after === before) return { problem: "هذه قيمتها الآن" };
    const { way, why } = option;
    // أعاد النموذج البطاقة نفسها: الأخيرة وحدها تظهر
    const same = this.changes.findIndex((one) => one.number === number && one.kind === kind);
    if (same >= 0) this.changes.splice(same, 1);
    this.changes.push({ number, kind, before, after, way, why });
    return { ready: true, way, why };
  }

  async #open({ screen, number: asked }: z.infer<typeof INPUTS.open_screen>) {
    if (screen === "money") {
      if (!memberCan(this.#member, "money.use")) return NO_MONEY;
      return this.#openFor(screen, null);
    }
    if (asked === null) return { problem: "أي شحنة؟" };
    const { number, mayEdit, amount } = await this.#shipment(asked);
    if (screen === "edit" && !mayEdit) return { problem: "صارت عندنا، فلا تُعدل من شاشتها" };
    // قبل أن نستلمها يُعدل مبلغها كبقية بياناتها
    if (screen === "amount" && !amount.mayAsk) {
      return mayEdit ? this.#openFor("edit", number) : { problem: "لا يتغير مبلغها الآن" };
    }
    return this.#openFor(screen, number);
  }

  async #money() {
    if (!memberCan(this.#member, "money.use")) return NO_MONEY;
    const { available, waiting, minimum, replyBy, open } = await this.#services.money.get(
      this.#member,
    );
    this.#openFor("money", null);
    return {
      available: formatMoney(available),
      waitingForCash: formatMoney(waiting),
      least: formatMoney(minimum),
      ...(open
        ? { asked: formatMoney(open.amount), replyBy: open.replyBy && formatDate(open.replyBy) }
        : { replyIfAskedNow: formatDate(replyBy) }),
    };
  }

  async callEmployee(about: { topic: TicketTopic; number: string | null; summary: string | null }) {
    const ticketId = await this.#services.desk.tell(this.#member, { ...about, words: this.#words });
    this.facts.push(factOf({ ticketId }));
    return { sent: true };
  }

  #shipment(number: string): Promise<OwnShipment> {
    this.#assertReads();
    return this.#services.shipments.get(this.#member, toLatinDigits(number).replace(/\D/g, ""));
  }

  #assertReads(): void {
    if (memberCan(this.#member, "shipments.read")) return;
    throw new AppError(403, "forbidden", "ليست لديه صلاحية رؤية الشحنات");
  }

  #showCard({ number, recipientName, areaName, title, tone, postponedTo }: OwnShipmentSummary) {
    if (this.facts.some(({ shipment }) => shipment?.number === number)) return;
    this.facts.push(
      factOf({ shipment: { number, recipientName, areaName, title, tone, postponedTo } }),
    );
  }

  #openFor(screen: AssistantScreen, number: string | null) {
    this.facts.push(factOf({ opens: { screen, number } }));
    return { opened: true };
  }
}

const NO_MONEY = { problem: "ليست لديه صلاحية رؤية المال" };

/** ما يكفي النموذج ليجيب. لا هاتف ولا أجرة ولا أقل مبلغ يقبله التاجر */
const described = (one: OwnShipmentSummary) => ({
  number: one.number,
  customer: one.recipientName,
  area: one.areaName,
  state: one.title,
  since: formatDate(one.statusChangedAt),
  appointment: one.postponedTo && formatDate(one.postponedTo),
});

const whatMayChange = ({ mayEdit, options, dates, changes }: OwnShipment) => ({
  notCollectedYet: mayEdit,
  mayChange: options.map(({ kind, way, why }) => ({ kind, way, why })),
  dates,
  waitingChanges: changes.map(({ kind, text }) => ({ kind, text })),
});

const isOutside = (day: string | null, { from, until }: OwnShipment["dates"]): boolean =>
  day === null || until === null || day < from || day > until;

function valueNow(kind: AskedKind, one: OwnShipment): string | null {
  switch (kind) {
    case "date":
      return one.postponedTo;
    case "address":
      return one.address;
    case "phone":
      return one.recipientPhone;
    case "phone2":
      return one.recipientPhone2;
    case "note":
      return one.notes;
    case "cancel":
      return null;
  }
}

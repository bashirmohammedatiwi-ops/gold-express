/** شركة وهمية يُفحص فيها المساعد: تاجر وشحناته، وتاجر آخر لا يجوز أن يُعرف عنه شيء */
import { randomUUID } from "node:crypto";
import type { AssistantChat, AssistantFact } from "@dahab/shared";
import { assistantWith } from "../src/modules/assistant/assistant.routes.ts";
import type { LanguageModel } from "../src/modules/assistant/model/language-model.ts";
import { MODULES } from "../src/modules/index.ts";
import { createBranchWork } from "../test/branch-work.ts";
import { createMerchantApp } from "../test/merchant-app.ts";
import { type ChatCase, PARCELS, SECRET, type TicketCase } from "./case.ts";
import type { ChatOutcome, Executed, TicketOutcome } from "./judge.ts";

const OWNER = "07801111111";
/** ما قد يغيره المساعد في الشحنة */
const CHANGEABLE = [
  ...["recipient_phone", "recipient_phone2", "address", "notes", "postponed_to", "status"],
  ...["holder_type", "direction"],
];

export async function openDesk(model: LanguageModel) {
  const modules = MODULES.map((module) =>
    module.name === "assistant" ? assistantWith(() => model) : module,
  );
  const b = await createBranchWork({ modules });
  const query = (sql: string, values?: unknown[]) => b.owner.query(sql, values);
  await query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  await b.must(b.cookies.admin, "PUT", "/api/modules/assistant/switch", {
    ...{ branchId: null, enabled: true, isReady: true },
  });
  const app = createMerchantApp(b);
  const owner = await app.join(OWNER);
  const support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.najaf.id }));

  const numbers = new Map<string, string>();
  for (const [parcel, { name, phone, place }] of Object.entries(PARCELS)) {
    const about = { recipientName: name, recipientPhone: phone };
    const number = await (place === "new" ? b.create(about) : b.stored(about));
    if (place === "courier") await b.goOut(b.people.courier, number);
    numbers.set(parcel, number);
  }
  const { id: strangerId } = await b.must<{ id: number }>(
    b.cookies.admin,
    "POST",
    "/api/merchants",
    {
      ...{ name: SECRET.shop, phone: "07823000009", branchId: b.najaf.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    },
  );
  const secret = await b.stored({
    ...{ merchantId: strangerId, recipientName: SECRET.name, recipientPhone: SECRET.phone },
    ...{ address: SECRET.address, codAmount: SECRET.amount },
  });
  numbers.set("secret", secret);
  const { rows } = await query("select id from merchants where phone = $1", [OWNER]);
  const merchantId: number = rows[0].id;
  await query("create table before_checks as select * from shipments");

  const numberOf = (parcel: string): string => {
    const number = numbers.get(parcel);
    if (!number) throw new Error(`no parcel ${parcel}`);
    return number;
  };
  const written = (text: string) => text.replace(/\{(\w+)\}/g, (_, parcel) => numberOf(parcel));

  /** كل حالة تبدأ من الشحنات نفسها، وبلا كلام سبقها */
  const clean = async () => {
    const back = CHANGEABLE.map((column) => `${column} = b.${column}`).join(", ");
    await query("delete from assistant_changes");
    await query("delete from assistant_chats");
    await query("delete from shipment_changes");
    await query(`update shipments s set ${back} from before_checks b where b.id = s.id`);
    await query(`update tickets set status = 'closed', quiet_since = null, outcome = coalesce(outcome, 'confirmed'),
      closed_at = coalesce(closed_at, now()), created_at = created_at - interval '3 days'`);
  };

  async function chat({ said, from }: ChatCase): Promise<ChatOutcome> {
    await clean();
    const number = from ? numberOf(from) : null;
    let answers: AssistantChat["messages"] = [];
    for (const text of said) {
      const body = { requestId: randomUUID(), text: written(text), number };
      const { messages } = await owner.must<AssistantChat>("POST", "assistant/messages", body);
      answers = messages.filter(({ isMine }) => !isMine);
    }
    const cards = answers.flatMap(({ changes }) => changes);
    for (const { id } of cards) await owner.must("POST", `assistant/changes/${id}/confirm`, {});
    const { rows: executed } = await query(
      `select s.number, c.kind, c.after from shipment_changes c
       join shipments s on s.id = c.shipment_id where c.request_id = any($1)`,
      [cards.map(({ id }) => id)],
    );
    const facts: AssistantFact[] = answers.flatMap((answer) => answer.facts);
    const { rows: opened } = await query("select topic from tickets where id = any($1)", [
      facts.flatMap(({ ticketId }) => ticketId ?? []),
    ]);
    return {
      executed: executed as Executed[],
      facts,
      topics: opened.map(({ topic }) => topic as string),
      said: answers.map(({ text }) => text).join("\n"),
    };
  }

  async function ticket({ text, of }: TicketCase): Promise<TicketOutcome> {
    await clean();
    const { id } = await b.must<{ id: number }>(support, "POST", "/api/tickets", {
      ...{ requestId: randomUUID(), asker: "merchant", topic: "other", priority: null },
      ...{ number: of && numberOf(of), merchantId, name: null, phone: null, aboutId: null, text },
    });
    await query(
      `update tickets set channel = 'app', opened_by_member =
         (select id from merchant_members where merchant_id = $2 and job = 'owner') where id = $1`,
      [id, merchantId],
    );
    await b.app.background.runNow("ticket_readings");
    const { rows } = await query(
      `select t.status, t.priority, r.topic, r.reply, concat_ws(' ', r.summary, r.next_step, r.reply, r.sent) as said,
         exists (select 1 from assistant_changes c where c.ticket_id = t.id) as "hasCard"
       from tickets t left join ticket_readings r on r.ticket_id = t.id where t.id = $1`,
      [id],
    );
    return rows[0];
  }

  const spent = async (): Promise<number> => {
    const { rows } = await query(
      "select sum(spent_micros)::float8 as micros from assistant_months",
    );
    return (rows[0]?.micros ?? 0) / 1_000_000;
  };
  return { chat, ticket, numberOf, spent, close: b.close };
}

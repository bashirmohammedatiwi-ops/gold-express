/**
 * جواب نظام التاجر عن شحنة حقيقية. يمر بقواعد التغيير نفسها التي يمر بها تطبيقه،
 * ويُكتب في خط الشحنة باسم مفتاحه، فيراه من يتابعها قبل أن يتصل.
 */
import { randomUUID } from "node:crypto";
import {
  type ApiAnswered,
  type ApiAnswerInput,
  callResult,
  changeStopped,
  mayAskChange,
  ownChangeBody,
} from "@dahab/shared";
import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipmentEvents } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import type { Member } from "../../lib/member.ts";
import { currentValue, situationOf } from "../changes/change-facts.ts";
import { openChangesOf } from "../changes/change-file.ts";
import type { OwnChangesService } from "../changes/own-changes.service.ts";
import { lockOwn } from "../merchant-shipments/own-shipment-row.ts";
import { waitForOrder } from "../shipments/order-parcels.ts";
import { recordEvent, type ShipmentRow, signedBy } from "../shipments/shipment-row.ts";
import { changeIn, saidBy, type WantedChange } from "./answers.ts";
import { ApiProblem } from "./api-problem.ts";

/** المكالمة نفسها إذا أُرسلت ثانية خلال ساعة */
const SAME_CALL = sql`now() - interval '1 hour'`;

export async function answerLive(
  tx: Tx,
  member: Member,
  { number, answer, meta }: { number: string; answer: ApiAnswerInput; meta: RequestMeta },
  changes: Pick<OwnChangesService, "askIn">,
): Promise<ApiAnswered["result"]> {
  await waitForOrder(tx, number);
  const row = await lockOwn(tx, member, number);
  if (row.status === "new") throw new ApiProblem(409, "still_yours");
  const wanted = changeIn(answer);
  if (!wanted) {
    const { facts } = await elevated(tx, () => situationOf(tx, row));
    if (changeStopped(facts)) throw new ApiProblem(409, "cannot_change_now");
    if (!(await wasTold(tx, row, answer))) await tell(tx, member, row, answer);
    return "done";
  }
  if (!mayAskChange(member, wanted.kind)) throw new ApiProblem(403, "key_not_allowed");
  const before = await answeredBefore(tx, row, wanted);
  if (before) return before;
  const { note } = answer;
  const said = callResult(saidBy(answer).result).label;
  const body = ownChangeBody.parse({
    ...{ ...wanted, requestId: randomUUID(), toStaff: true },
    reason: note ? `${said}. ${note}`.slice(0, 400) : said,
  });
  const way = await changes.askIn(tx, member, row, body, meta);
  // موعد أو رقم نُفذ يظهر في الخط بنفسه. وما ينتظر، وكل مكالمة، يحتاج سطراً يقرؤه من يتابعها
  if (way === "staff" || answer.answer === "call") await tell(tx, member, row, answer);
  return way === "now" ? "done" : "waiting";
}

/** أُرسل من قبل ونُفذ، أو ينتظر الموظف */
async function answeredBefore(
  tx: Tx,
  row: ShipmentRow,
  { kind, value }: WantedChange,
): Promise<ApiAnswered["result"] | null> {
  if (value !== null && currentValue(kind, row) === value) return "done";
  const open = await elevated(tx, () => openChangesOf(tx, row.id));
  const isWaiting = open.some(
    (one) =>
      one.kind === kind &&
      one.status === "asked" &&
      one.asker === "merchant" &&
      one.after === value,
  );
  return isWaiting ? "waiting" : null;
}

const IS_CALL = and(eq(shipmentEvents.type, "call"), isNotNull(shipmentEvents.memberId));
const wasTold = async (tx: Tx, row: ShipmentRow, answer: ApiAnswerInput): Promise<boolean> =>
  (await tx.$count(
    shipmentEvents,
    and(
      eq(shipmentEvents.shipmentId, row.id),
      gt(shipmentEvents.at, SAME_CALL),
      IS_CALL,
      sql`${shipmentEvents.details} ->> 'result' = ${saidBy(answer).result}`,
    ),
  )) > 0;

const tell = (tx: Tx, member: Member, row: ShipmentRow, answer: ApiAnswerInput): Promise<void> =>
  recordEvent(tx, row, {
    ...{ type: "call", note: answer.note, ...signedBy({ member }, row) },
    details: {
      ...saidBy(answer),
      isMerchants: true,
      ...("date" in answer && { date: answer.date }),
    },
  });

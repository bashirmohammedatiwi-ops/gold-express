/** ينفذ ما حان وقته. كل شحنة وحدها في معاملتها، وما تغيّر حالها قبله يُترك */
import {
  deadline,
  type FollowUpKind,
  followUpAfter,
  nextWorkDay,
  visitsProven,
  type Workplace,
} from "@dahab/shared";
import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { automaticSteps, reasons, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { BATCH, drain } from "../../lib/in-turn.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { needFollowUp } from "../follow-ups/follow-up-file.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { isStuck, type Step, triedAgain } from "./automatic-plan.ts";

type Acts = Pick<OperationsService, "setDateFor" | "confirmReturnFor">;
/** كما يُكتب في الخط الزمني */
const SYSTEM = { system: "تلقائي" } as const;

export const runAutomaticSteps = (db: Db, operations: Acts): Promise<void> =>
  drain(
    (after) =>
      db.asSystem((tx) =>
        tx
          .select({ id: automaticSteps.id })
          .from(automaticSteps)
          .where(
            and(
              isNull(automaticSteps.closedAt),
              lte(automaticSteps.dueAt, new Date()),
              sql`${automaticSteps.id} > ${after}`,
            ),
          )
          .orderBy(asc(automaticSteps.id))
          .limit(BATCH),
      ),
    ({ id }) => db.asSystem((tx) => runOne(tx, operations, id)),
  );

async function runOne(tx: Tx, operations: Acts, id: number): Promise<void> {
  const isIt = and(eq(automaticSteps.id, id), isNull(automaticSteps.closedAt));
  const [found] = await tx
    .select({ shipmentId: automaticSteps.shipmentId })
    .from(automaticSteps)
    .where(isIt);
  if (!found) return;
  // الشحنة أولاً كما يقفلها كل من يغيرها، ثم موعدها: قد يكون غيره ألغاه ونحن ننتظر
  const [row] = await tx
    .select()
    .from(shipments)
    .where(eq(shipments.id, found.shipmentId))
    .for(SHIPMENT_LOCK);
  const [step] = await tx.select().from(automaticSteps).where(isIt).for("update");
  if (!row || !step) return;
  const outcome = await outcomeOf(tx, operations, row, step);
  await tx
    .update(automaticSteps)
    .set({ closedAt: new Date(), outcome })
    .where(eq(automaticSteps.id, id));
}

async function outcomeOf(
  tx: Tx,
  operations: Acts,
  row: ShipmentRow,
  step: Step,
): Promise<Step["outcome"]> {
  if (!isStuck(row)) return "dropped";
  const place = await workplaceOf(tx, row.currentBranchId);
  if (step.action === "return") {
    if (!visitsProven(row, place.rules)) return "dropped";
    await operations.confirmReturnFor(tx, SYSTEM, row, `${row.reasonText}، بعد آخر زيارة`);
    return "done";
  }
  try {
    const note = await retryNote(tx, row, step);
    await operations.setDateFor(tx, SYSTEM, row, { postponedTo: visitDay(place), note });
    return "done";
  } catch (error) {
    // انتهت أيام تأجيلها: لا تبقى بلا أحد
    if (!(error instanceof AppError)) throw error;
    const kind: FollowUpKind = followUpAfter(row, place.rules) ?? "no_answer";
    await needFollowUp(tx, row, kind);
    return "refused";
  }
}

/** اليوم إذا بقي من الدوام شيء. وما حان ليلاً أو في عطلة لأول يوم عمل */
function visitDay({ rules, calendar, today }: Workplace): string {
  const now = new Date();
  const next = deadline(now, { clock: "work", minutes: 0 }, { calendar, hours: rules });
  const isToday = next.getTime() - now.getTime() < 60_000;
  return isToday ? today : nextWorkDay(today, calendar);
}

async function retryNote(tx: Tx, row: ShipmentRow, { reasonId }: Step): Promise<string> {
  if (reasonId === null) return `${row.reasonText}، تُعاد المحاولة`;
  const [rule] = await tx.select().from(reasons).where(eq(reasons.id, reasonId));
  const time = (await triedAgain(tx, row.id, reasonId)) + 1;
  return `${row.reasonText}، تُعاد المحاولة ${time} من ${rule?.times ?? time}`;
}

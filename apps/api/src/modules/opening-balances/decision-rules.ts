/** أي قرار لكل قضية من قضايا الرصيد القديم، ومن لا يحق له أن يقرره */
import { can, isLateCorrection, type OpeningDecision, SYSTEM_PERMISSION } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { openings } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import type { CaseRow } from "../cases/case-file.ts";
import { uploadersOf } from "../openings/opening-store.ts";

export type Approved = typeof openings.$inferSelect & { approvedAt: Date; uploaders: string[] };

const ALLOWED: Partial<Record<CaseRow["kind"], OpeningDecision[]>> = {
  opening_objection: ["objection"],
  moved_delivered: ["delivered", "never_delivered"],
  moved_paid: ["not_paid", "was_paid"],
};

export const decisionsOf = (kind: CaseRow["kind"]): OpeningDecision[] | undefined => ALLOWED[kind];

export async function openingOf(tx: Tx, { openingId, shipmentId }: CaseRow): Promise<Approved> {
  const [opening] = await tx
    .select()
    .from(openings)
    .where(
      openingId === null
        ? sql`${openings.id} = (select opening_id from moved_shipments
            where shipment_id = ${shipmentId})`
        : eq(openings.id, openingId),
    );
  if (!opening?.approvedAt || opening.status !== "approved") throw notFound("نقل الفرع");
  const uploaders = await uploadersOf(tx, opening.id);
  return { ...opening, approvedAt: opening.approvedAt, uploaders };
}

/** إبقاء ما في الدفتر لا يحتاج المدير العام ولو تأخر */
const KEEPS = new Set<OpeningDecision>(["delivered", "not_paid"]);

/** سبب المنع، أو null إذا كان القرار له */
export function whyNot(actor: Actor, opening: Approved, decision: OpeningDecision): string | null {
  if (actor.scope !== "company" || !can(actor, "cases.decide")) return "تقررها الإدارة العامة";
  if (actor.id === opening.approvedBy || actor.id === opening.signedBy) {
    return "وافقت على هذه الدفعة، فيقرر فيها غيرك";
  }
  if (opening.uploaders.includes(actor.id)) return "رفعت ملفات هذه الدفعة، فيقرر فيها غيرك";
  if (KEEPS.has(decision) || can(actor, SYSTEM_PERMISSION)) return null;
  return isLateCorrection(opening.approvedAt, new Date())
    ? "مضت 60 يوماً على النقل، فالتصحيح للمدير العام"
    : null;
}

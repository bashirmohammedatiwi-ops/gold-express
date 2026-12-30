import { createHash } from "node:crypto";
import type { caseReportBody } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";

type Report = z.output<typeof caseReportBody>;
// نطابق المدخلات الأصلية لا الحقول التي تتغير أثناء التحقيق، ولا نكرر تخزين نص البلاغ.
function fingerprint(actor: Actor, body: Report) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        actor.id,
        actor.role,
        actor.scope,
        actor.regionId,
        actor.branchId,
        actor.stationId,
        actor.coverId,
        body.kind,
        body.number,
        body.courierId,
        body.merchantId,
        body.branchId,
        body.value,
        body.note,
      ]),
    )
    .digest("hex");
}

export async function priorReport(tx: Tx, actor: Actor, body: Report) {
  const key = body.requestId?.toLowerCase();
  if (!key) return;
  // الحجز قبل قفل الشحنة وتغيير المستحقات. نتيجة البلاغ الخاص إيصال فقط.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('case_report'),hashtext(${key}))`);
  const [prior] = await elevated(tx, () =>
    tx
      .select({ id: cases.id, creator: cases.openedBy, original: cases.reportFingerprint })
      .from(cases)
      .where(eq(cases.reportRequestId, key)),
  );
  if (!prior) return;
  if (prior.creator !== actor.id || prior.original !== fingerprint(actor, body))
    throw new AppError(409, "request_reused", "رقم العملية مستعمل لبلاغ آخر. راجع سجل القضايا.");
  return prior.id;
}

export async function rememberReport(tx: Tx, actor: Actor, body: Report, id: number) {
  const place = { branchId: cases.branchId, isPrivate: cases.isPrivate };
  const key = body.requestId;
  return elevated(tx, async () =>
    onlyRow(
      key
        ? await tx
            .update(cases)
            .set({ reportRequestId: key, reportFingerprint: fingerprint(actor, body) })
            .where(eq(cases.id, id))
            .returning(place)
        : await tx.select(place).from(cases).where(eq(cases.id, id)),
    ),
  );
}

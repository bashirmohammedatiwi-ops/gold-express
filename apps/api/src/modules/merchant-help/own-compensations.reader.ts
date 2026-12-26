/** تعويضات التاجر في تطبيقه: ما قررناه وسببه وكيف حُسب، ومن يجيب عنه، وحتى متى */
import {
  FOUND_ANSWER_DAYS,
  memberCan,
  type OwnCompensation,
  type OwnCompensationList,
  type OwnCompensationState,
  type OwnHelp,
  type ownCompensationListQuery,
} from "@dahab/shared";
import { and, desc, eq, inArray, isNull, lt, or, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  branches,
  cases,
  compensationSteps,
  compensations,
  merchantMembers,
} from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import {
  type CompensationRow,
  merchantAnswers,
  objectBy,
  type StepRow,
} from "../compensations/compensation-rules.ts";
import { namesOf } from "./own-ticket-view.ts";

/** ينتظر جواباً معاً أكثر من هذا نادر، والباقي في قائمة التعويضات */
const MOST_DECISIONS = 20;

export class OwnCompensationsReader {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  help(member: Member): Promise<OwnHelp> {
    return this.#db.asMember(member, async (tx) => {
      const { rules } = await workplaceOf(tx, member.branchId);
      const branch = onlyRow(
        await elevated(tx, () =>
          tx
            .select({ name: branches.name, phone: branches.phone })
            .from(branches)
            .where(eq(branches.id, member.branchId)),
        ),
      );
      return {
        branchName: branch.name,
        branchPhone: branch.phone,
        opensAt: rules.opensAt,
        closesAt: rules.closesAt,
        decisions: await readOwnCompensations(
          tx,
          member,
          await waitsForAnswer(tx, member),
          MOST_DECISIONS,
        ),
      };
    });
  }

  list(
    member: Member,
    { cursor }: z.output<typeof ownCompensationListQuery>,
    size = PAGE,
  ): Promise<OwnCompensationList> {
    const before = cursor ? lt(compensations.id, cursor) : undefined;
    return this.#db.asMember(member, async (tx) =>
      pageOf(await readOwnCompensations(tx, member, before, size + 1), ({ id }) => id, size),
    );
  }

  get(member: Member, id: number): Promise<OwnCompensation> {
    return this.#db.asMember(member, async (tx) => {
      const [found] = await readOwnCompensations(tx, member, eq(compensations.id, id), 1);
      if (!found) throw notFound("التعويض");
      return found;
    });
  }
}

/** وافقنا عليه ولم يجب، أو دُفع ثم وُجدت شحنته */
async function waitsForAnswer(tx: Tx, { merchantId }: Member): Promise<SQL | undefined> {
  const found = await elevated(tx, () =>
    tx
      .select({ shipmentId: cases.shipmentId })
      .from(cases)
      .innerJoin(compensations, eq(compensations.shipmentId, cases.shipmentId))
      .where(
        and(
          eq(compensations.merchantId, merchantId),
          eq(cases.kind, "found_after_payment"),
          isNull(cases.closedAt),
        ),
      ),
  );
  const ids = found.flatMap(({ shipmentId }) => shipmentId ?? []);
  return or(
    eq(compensations.status, "approved"),
    ids.length > 0
      ? and(inArray(compensations.shipmentId, ids), eq(compensations.status, "paid"))
      : undefined,
  );
}

export async function readOwnCompensations(
  tx: Tx,
  member: Member,
  where: SQL | undefined,
  limit: number,
): Promise<OwnCompensation[]> {
  const rows = await tx
    .select()
    .from(compensations)
    .where(and(eq(compensations.merchantId, member.merchantId), where))
    .orderBy(desc(compensations.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const steps = await tx
    .select()
    .from(compensationSteps)
    .where(
      inArray(
        compensationSteps.compensationId,
        rows.map(({ id }) => id),
      ),
    )
    .orderBy(compensationSteps.id);
  const shipmentIds = rows.map(({ shipmentId }) => shipmentId);
  const { names, found } = await elevated(tx, async () => ({
    names: await namesOf(tx, shipmentIds),
    found: await foundOf(tx, shipmentIds),
  }));
  const ownerName = await nameOfOwner(tx, member);
  return rows.map((row) => {
    const { number = "", recipientName = null } =
      names.find(({ id }) => id === row.shipmentId) ?? {};
    return {
      ...toOwn(member, {
        row,
        history: steps.filter(({ compensationId }) => compensationId === row.id),
        foundAt: found.get(row.shipmentId) ?? null,
        ownerName,
      }),
      number,
      recipientName,
    };
  });
}

/** متى وُجدت، لما ينتظر جواب التاجر */
async function foundOf(tx: Tx, shipmentIds: number[]): Promise<Map<number, Date>> {
  const rows = await tx
    .select({ shipmentId: cases.shipmentId, at: cases.openedAt })
    .from(cases)
    .where(
      and(
        inArray(cases.shipmentId, shipmentIds),
        eq(cases.kind, "found_after_payment"),
        isNull(cases.closedAt),
      ),
    );
  return new Map(rows.map(({ shipmentId, at }) => [shipmentId ?? 0, at]));
}

const nameOfOwner = async (tx: Tx, { merchantId }: Member): Promise<string> =>
  onlyRow(
    await tx
      .select({ name: merchantMembers.fullName })
      .from(merchantMembers)
      .where(
        and(
          eq(merchantMembers.merchantId, merchantId),
          eq(merchantMembers.job, "owner"),
          isNull(merchantMembers.stoppedAt),
        ),
      ),
  ).name;

interface OwnFile {
  row: CompensationRow;
  history: readonly StepRow[];
  foundAt: Date | null;
  ownerName: string;
}

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

function toOwn(
  member: Member,
  { row, history, foundAt, ownerName }: OwnFile,
): Omit<OwnCompensation, "number" | "recipientName"> {
  const state = stateOf(row, foundAt);
  const answers = merchantAnswers({ row, isFound: foundAt !== null });
  const decides = memberCan(member, "money.use");
  // المبلغ ناقص الأجرة، فمن لا يراها يعرفها منه
  const seesAmount = decides || memberCan(member, "fee.read");
  const decision = history.findLast(({ step }) => step === "approve" || step === "reject");
  const isDecided = state !== "counting" && state !== "objected";
  return {
    id: row.id,
    state,
    reason: row.reason,
    basis: row.basis,
    amount: seesAmount && isDecided ? row.amount : null,
    paidAmount: seesAmount ? row.paidAmount : null,
    why: isDecided ? (decision?.note ?? null) : null,
    decidedAt: isDecided ? iso(row.approvedAt ?? row.endedAt) : null,
    answerBy:
      state === "answer" ? iso(row.payBy) : state === "found" ? iso(foundEnds(foundAt)) : null,
    objectBy: answers.includes("object") ? iso(objectBy(row)) : null,
    waitsForName: !decides && (state === "answer" || state === "found") ? ownerName : null,
    answers: decides ? answers : [],
  };
}

const foundEnds = (at: Date | null): Date | null =>
  at && new Date(at.getTime() + FOUND_ANSWER_DAYS * 86_400_000);

function stateOf({ status }: CompensationRow, foundAt: Date | null): OwnCompensationState {
  if (foundAt && (status === "approved" || status === "paid")) return "found";
  const states = {
    proposed: "counting",
    approved: "answer",
    objected: "objected",
    paid: "paid",
    rejected: "refused",
    taken_back: "returned",
  } as const;
  return states[status];
}

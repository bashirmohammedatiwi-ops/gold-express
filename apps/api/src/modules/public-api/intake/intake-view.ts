/** رابط الاستقبال كما يراه صاحب الحساب: ما يصل، وأين كل حقل، وما لم يُنشأ */
import {
  guessPaths,
  type Intake,
  NEEDED_PATHS,
  type OrderPaths,
  ordersInThousands,
  type SentOrder,
  type UploadField,
  valueAt,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../../db/client.ts";
import { intakeOrders, keyIntakes } from "../../../db/schema/index.ts";

/** آخر ما وصل يكفي لمعرفة حقوله. الحقل الفارغ في طلب يظهر في غيره */
const SAMPLES = 20;
const SHOWN = 50;

export async function findIntake(tx: Tx, keyId: number) {
  const [intake] = await tx.select().from(keyIntakes).where(eq(keyIntakes.keyId, keyId));
  return intake;
}

export async function viewIntake(tx: Tx, keyId: number): Promise<Intake | null> {
  const intake = await findIntake(tx, keyId);
  if (!intake) return null;
  const isHis = eq(intakeOrders.keyId, keyId);
  const last = await tx
    .select()
    .from(intakeOrders)
    .where(isHis)
    .orderBy(desc(intakeOrders.id))
    .limit(SAMPLES);
  const samples: SentOrder = Object.assign({}, ...last.map(({ sent }) => sent).reverse());
  const paths = intake.paths ?? guessPaths(Object.keys(samples));
  const orders = last.map(({ sent }) => sent);
  return {
    lastAt: last[0]?.at.toISOString() ?? null,
    paths: Object.entries(samples).map(([path, sample]) => ({ path, sample })),
    fields: (Object.entries(paths) as [UploadField, string][]).map(([field, path]) => ({
      field,
      path,
    })),
    isSaved: intake.paths !== null,
    needed: [...NEEDED_PATHS],
    inThousands: intake.inThousands,
    asksThousands: ordersInThousands(orders, paths),
    ...(await countsOf(tx, keyId)),
    problems: await problemsOf(tx, keyId, paths, isNull(intakeOrders.number)),
    changed: await problemsOf(tx, keyId, paths, isNotNull(intakeOrders.number)),
  };
}

async function countsOf(tx: Tx, keyId: number) {
  const { number, problem } = intakeOrders;
  const countIf = (condition: ReturnType<typeof and>) =>
    sql<number>`count(*) filter (where ${condition})::int`;
  return onlyRow(
    await tx
      .select({
        created: countIf(isNotNull(number)),
        waiting: countIf(and(isNull(number), isNull(problem))),
        refused: countIf(and(isNull(number), isNotNull(problem))),
      })
      .from(intakeOrders)
      .where(eq(intakeOrders.keyId, keyId)),
  );
}

async function problemsOf(tx: Tx, keyId: number, paths: OrderPaths, which: SQL) {
  const { id, at, reference, sent, problem } = intakeOrders;
  const rows = await tx
    .select({ id, at, reference, sent, text: sql<string>`${problem}` })
    .from(intakeOrders)
    .where(and(eq(intakeOrders.keyId, keyId), which, isNotNull(problem)))
    .orderBy(desc(id))
    .limit(SHOWN);
  return rows.map(({ sent: order, at: when, ...row }) => ({
    ...row,
    at: when.toISOString(),
    name: valueAt(order, paths.name) ?? null,
    phone: valueAt(order, paths.phone) ?? null,
  }));
}

/** كشف الشركة من نظامها: ما انتهى فيه في الفترة، وما ننتظره ولم يذكره يُسأل عنه واحدة واحدة */
import type { StatementLine } from "@dahab/shared";
import { inArray } from "drizzle-orm";
import type { Db } from "../../../db/client.ts";
import { carrierParcels } from "../../../db/schema/index.ts";
import { AppError } from "../../../lib/errors.ts";
import type { Connector, SystemLine } from "../link/connector.ts";
import { chunksOf, expectedIn } from "./our-side.ts";
import type { Period } from "./period.ts";

/** أسئلة عن شحنات بعينها. ما بقي بعدها يظهر «لا يذكرها كشفها» */
const MOST_ASKED = 200;

export async function statementFrom(
  db: Db,
  connector: Connector,
  carrierId: number,
  period: Period,
): Promise<StatementLine[]> {
  const numbers = await db.asSystem(async (tx) => {
    const found: string[] = [];
    for (const ids of chunksOf(await expectedIn(tx, carrierId, period))) {
      const rows = await tx
        .select({ number: carrierParcels.number })
        .from(carrierParcels)
        .where(inArray(carrierParcels.id, ids));
      found.push(...rows.flatMap(({ number }) => number ?? []));
    }
    return found;
  });
  try {
    const listed = await connector.statement(period);
    const named = new Set(listed.map(({ number }) => number));
    const rest = numbers.filter((number) => !named.has(number)).slice(0, MOST_ASKED);
    const asked: SystemLine[] = [];
    for (const number of rest) {
      const line = await connector.line(number);
      if (line) asked.push(line);
    }
    return [...listed, ...asked].map(({ number, reference, ...said }, index) => ({
      ...said,
      ...{ line: index + 1, number: reference ?? number, theirNumber: number },
    }));
  } catch (error) {
    if (error instanceof AppError) throw error;
    const why = error instanceof Error ? error.message : "تعذر الاتصال";
    throw new AppError(502, "carrier_system", `لم يُعطنا نظامها كشفه: ${why}`);
  }
}

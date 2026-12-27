/** ملف إعداد: كل سطر يُنفَّذ بقواعد شاشته نفسها، ثم يبقى كله أو يُلغى كله. الفحص حفظٌ نلغيه */
import {
  counted,
  type FeeChange,
  readSetupFile,
  SETUP_LIMITS,
  type SetupFields,
  type SetupFileKind,
  type SetupResult,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { type Column, type ExportDocument, sheet } from "../../exports/document.ts";
import type { Actor } from "../actor.ts";
import { AppError, fromUniqueViolation, invalidField } from "../errors.ts";
import { rehearse } from "../rehearsal.ts";
import { TableReader } from "./table-reader.ts";

/** ما فعله السطر، والسعر قبله وبعده إذا كان سعراً */
export interface Applied {
  did: "added" | "changed" | "same" | "waiting";
  fee?: Omit<FeeChange, "line">;
}
/** ما يُعرض من الأسطر المرفوضة. من صحّحها يرفع الملف ثانية فيرى الباقي */
const SHOWN = 50;

interface SetupFile<K extends SetupFileKind> {
  kind: K;
  bytes: Buffer;
  /** بدونه يُفحص ولا يُحفظ */
  save: boolean;
  /** ما لا يتكرر في الملف */
  keyOf: (fields: SetupFields[K]) => string;
  /** قبل أول سطر، في المعاملة نفسها، ومعه ما فُهم من الأسطر. يرجع ما ينفّذ السطر الواحد */
  prepare: (
    tx: Tx,
    rows: SetupFields[K][],
  ) => Promise<(tx: Tx, fields: SetupFields[K]) => Promise<Applied>>;
}

export class SetupFiles {
  readonly #db: Db;
  readonly #reader = new TableReader();

  constructor(db: Db) {
    this.#db = db;
  }

  async receive<K extends SetupFileKind>(actor: Actor, file: SetupFile<K>): Promise<SetupResult> {
    const rows = rowsIn(file.kind, await this.#reader.lines(file.bytes));
    return rehearse(this.#db, actor, async (tx) => {
      // ملفان معاً ينتظر أحدهما الآخر، فلا يتوقفان على الأسطر نفسها
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('setup_file'))`);
      const apply = await file.prepare(
        tx,
        rows.flatMap(({ fields }) => fields ?? []),
      );
      const count = { added: 0, changed: 0, same: 0, waiting: 0 };
      const problems: SetupResult["problems"] = [];
      const fees: FeeChange[] = [];
      const seen = new Map<string, number>();
      for (const { line, fields, problem } of rows) {
        const key = fields && file.keyOf(fields);
        const twin = key === null ? undefined : seen.get(key);
        const answer =
          fields === null || twin !== undefined
            ? (problem ?? `مكرر في السطر ${twin}`)
            : await applied(tx, (inner) => apply(inner, fields));
        if (typeof answer === "string") problems.push({ line, problem: answer });
        else {
          count[answer.did] += 1;
          if (answer.fee && answer.did !== "same") fees.push({ line, ...answer.fee });
        }
        if (key !== null && twin === undefined) seen.set(key, line);
      }
      const isSaved = file.save && problems.length === 0;
      return {
        keep: isSaved,
        result: {
          ...{ isSaved, ...count, fees: fees.sort((a, b) => jump(b) - jump(a)) },
          ...{ refused: problems.length, problems: problems.slice(0, SHOWN) },
        },
      };
    });
  }
}

/** كم مرة تضاعف السعر أو نقص. الصفر الزائد والناقص يظهران أولاً */
const jump = ({ before, after }: FeeChange): number =>
  before && after ? Math.abs(Math.log(after / before)) : 0;

/** السطر المرفوض لا يُفسد المعاملة على ما بعده، فتظهر الأسباب كلها من رفعة واحدة */
async function applied(tx: Tx, run: (tx: Tx) => Promise<Applied>): Promise<Applied | string> {
  try {
    return await tx.transaction(run);
  } catch (error) {
    const refusal = error instanceof AppError ? error : fromUniqueViolation(error);
    if (!refusal) throw error;
    return refusal.message;
  }
}

function rowsIn<K extends SetupFileKind>(kind: K, lines: string[][]) {
  const read = readSetupFile(kind, lines);
  if ("missing" in read) {
    throw invalidField("file", `لا يوجد عمود «${read.missing}». استعمل القالب أو ملف التنزيل`);
  }
  if (read.rows.length === 0) throw invalidField("file", "الملف فارغ تحت العناوين");
  if (read.rows.length > SETUP_LIMITS.rows) {
    throw invalidField("file", `في الملف أكثر من ${counted(SETUP_LIMITS.rows, "line", "object")}`);
  }
  return read.rows;
}

/** قالب فارغ، ومثاله في ورقة وحده فلا يُرفع مع البيانات */
export function templateDocument(
  title: string,
  { note, headers, sample }: { note: string; headers: string[]; sample: string[] },
): ExportDocument {
  const columns: Column<string[]>[] = headers.map((label, i) => ({
    label,
    value: (cells) => cells[i] || null,
  }));
  return {
    title,
    about: [["كيف يُملأ", note]],
    sheets: [sheet(title, columns, []), sheet("مثال", columns, [sample])],
  };
}

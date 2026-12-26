/** ملف جدول رفعه أحد: يُقرأ في خيط وحده، وبالدور، وما لا يُقرأ يعود سببه لصاحبه */
import { AppError, invalidField } from "../errors.ts";
import { inWorker, Turns } from "../turns.ts";
import type { FileRead } from "./read-file.worker.ts";
import { isOldExcel } from "./table-file.ts";

/** ملفات تنتظر دورها في السيرفر الواحد */
const MOST_READING = 20;
/** أكبر ملف مقبول يأخذ أقل من نصفها */
const READING_LIMITS = { memoryMb: 512, ms: 15_000 };
const WORKER = new URL("./read-file.worker.ts", import.meta.url);

export class TableReader {
  readonly #turns = new Turns(MOST_READING, "ملفات كثيرة الآن. حاول بعد دقيقة");

  /** owner لما يصل من خارج الشركة: لا يملأ واحد الدور على غيره */
  async lines(bytes: Buffer, owner: number | null = null): Promise<string[][]> {
    if (isOldExcel(bytes)) {
      throw invalidField("file", "هذه نسخة Excel قديمة. افتحها واحفظها بصيغة xlsx");
    }
    try {
      const answer = await this.#turns.take(() => inWorker(WORKER, bytes, READING_LIMITS), owner);
      const read: FileRead = JSON.parse(answer.toString());
      if ("refused" in read) throw invalidField("file", read.refused);
      return read.lines;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw invalidField("file", "لم نستطع فتح الملف. احفظه بصيغة xlsx أو CSV وارفعه من جديد");
    }
  }
}

/**
 * مكان الملفات خارج القاعدة. الآن مجلد تشترك به السيرفرات.
 * الانتقال إلى مخزن ملفات خارجي يغيّر هذا الملف وحده.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export class FileStore {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  /** الاسم من عندنا، فلا يصل كلام مستخدم إلى نظام الملفات */
  async save(bytes: Buffer): Promise<string> {
    const key = randomUUID();
    const path = this.#pathOf(key);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, bytes, { mode: 0o600, flag: "wx" });
    return key;
  }

  read(key: string): Promise<Buffer> {
    return readFile(this.#pathOf(key));
  }

  remove(key: string): Promise<void> {
    return rm(this.#pathOf(key), { force: true });
  }

  /** في 256 مجلداً، فمجلد واحد فيه ملايين الملفات يبطئ القرص والنسخ */
  #pathOf(key: string): string {
    return join(this.#folder, key.slice(0, 2), key);
  }
}

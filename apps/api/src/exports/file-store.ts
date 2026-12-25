/**
 * مكان الملفات خارج القاعدة. الآن مجلد تشترك به السيرفرات.
 * الانتقال إلى مخزن ملفات خارجي يغيّر هذا الملف وحده.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export class FileStore {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

  /** الاسم من عندنا، فلا يصل كلام مستخدم إلى نظام الملفات */
  async save(bytes: Buffer): Promise<string> {
    const key = randomUUID();
    await mkdir(this.#folder, { recursive: true, mode: 0o700 });
    await writeFile(join(this.#folder, key), bytes, { mode: 0o600, flag: "wx" });
    return key;
  }

  read(key: string): Promise<Buffer> {
    return readFile(join(this.#folder, key));
  }

  remove(key: string): Promise<void> {
    return rm(join(this.#folder, key), { force: true });
  }
}

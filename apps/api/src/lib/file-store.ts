/** مكان الملفات خارج القاعدة: مجلد تشترك به السيرفرات، أو مخزن خارجي إذا كُتب عنوانه في الإعدادات */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Config } from "../config.ts";
import { BucketStore } from "./bucket-store.ts";

export interface FileStore {
  /** يُرجع اسم الملف. الاسم من عندنا، فلا يصل كلام مستخدم إلى نظام الملفات */
  save(bytes: Buffer): Promise<string>;
  read(key: string): Promise<Buffer>;
  /** لا يفشل إذا حُذف من قبل */
  remove(key: string): Promise<void>;
}

export class FolderStore implements FileStore {
  readonly #folder: string;

  constructor(folder: string) {
    this.#folder = folder;
  }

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

/** يكتب ملفاً صغيراً ويقرؤه ويحذفه. مخزن وقف أو مفتاح رُفض نعرفه قبل أن يشتكي منه أحد */
export async function tryStore(store: FileStore): Promise<void> {
  const key = await store.save(Buffer.from("trial"));
  await store.read(key);
  await store.remove(key);
}

type Settings = Pick<
  Config,
  "FILES_DIR" | "PHOTOS_DIR" | "BUCKET_URL" | "BUCKET_REGION" | "BUCKET_KEY_ID" | "BUCKET_KEY"
>;

/** الصور أدلة تبقى سنوات، والملفات تُحذف بعد أيام، فلكل منهما مكانه */
export function createStores(config: Settings): { photos: FileStore; files: FileStore } {
  const { BUCKET_URL: url, BUCKET_KEY_ID: keyId, BUCKET_KEY: key } = config;
  if (url && keyId && key) {
    const inside = (folder: string) =>
      new BucketStore({ url: `${url}/${folder}`, region: config.BUCKET_REGION, keyId, key });
    return {
      photos: inside("photos"),
      files: inside("files"),
    };
  }
  return { photos: new FolderStore(config.PHOTOS_DIR), files: new FolderStore(config.FILES_DIR) };
}
